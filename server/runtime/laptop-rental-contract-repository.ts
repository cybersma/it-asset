import type {
  Laptop,
  LaptopRentalContract,
  LaptopRentalModelRate
} from '../../src/types.js';
import { isValidDateOnly } from '../../src/lib/date-utils.js';
import {
  normalizeRentalModelKey,
  resolveLaptopRentalPrice
} from '../laptop-rental-contract-pricing.js';
import type { SqlDatabase, SqlStatement } from './sql-database.js';

type LaptopRentalPriceOverrideInput = {
  laptopId: string;
  monthlyRentalCost: number | null;
};

type ContractRow = {
  id: string;
  contractNo: string;
  monthlyRentalCost: number;
  rentalStartDate: string;
  rentalEndDate: string;
  createdAt: string;
  updatedAt: string;
};

type LaptopRow = Pick<
  Laptop,
  | 'id'
  | 'serialNumber'
  | 'model'
  | 'monthlyRentalCost'
  | 'rentalPriceOverride'
  | 'purchaseDate'
  | 'rentalEndDate'
  | 'ownershipType'
  | 'rentalContractId'
>;

export class LaptopRentalContractError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400
  ) {
    super(message);
    this.name = 'LaptopRentalContractError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeIds(value: unknown, label: string, deduplicate = false): string[] {
  if (!Array.isArray(value)) throw new LaptopRentalContractError(`Danh sách ${label} không hợp lệ`);
  const ids = value.map(id => typeof id === 'string' ? id.trim() : '');
  if (ids.some(id => !id)) throw new LaptopRentalContractError(`Danh sách ${label} không hợp lệ`);
  if (!deduplicate && new Set(ids).size !== ids.length) {
    throw new LaptopRentalContractError(`Danh sách ${label} không hợp lệ`);
  }
  return deduplicate ? [...new Set(ids)] : ids;
}

function normalizeModelRates(value: unknown): LaptopRentalModelRate[] {
  if (!Array.isArray(value)) throw new LaptopRentalContractError('Danh sách giá theo model không hợp lệ');
  const models = new Set<string>();
  return value.map(rate => {
    if (!isRecord(rate)) throw new LaptopRentalContractError('Giá theo model không hợp lệ');
    const model = typeof rate.model === 'string' ? rate.model.trim().replace(/\s+/g, ' ') : '';
    const monthlyRentalCost = Number(rate.monthlyRentalCost);
    const key = normalizeRentalModelKey(model);
    if (!model || model.length > 150) {
      throw new LaptopRentalContractError('Tên model áp dụng giá thuê không hợp lệ');
    }
    if (models.has(key)) throw new LaptopRentalContractError(`Model ${model} bị khai báo giá nhiều lần`);
    if (!Number.isFinite(monthlyRentalCost) || monthlyRentalCost <= 0) {
      throw new LaptopRentalContractError(`Giá thuê cho model ${model} phải lớn hơn 0`);
    }
    models.add(key);
    return { model, monthlyRentalCost };
  });
}

function normalizeOverrides(value: unknown): Map<string, number | null> {
  if (value == null) return new Map();
  if (!Array.isArray(value)) {
    throw new LaptopRentalContractError('Danh sách giá riêng từng Laptop không hợp lệ');
  }
  const overrides = new Map<string, number | null>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.laptopId !== 'string' || !entry.laptopId.trim()) {
      throw new LaptopRentalContractError('Laptop áp dụng giá riêng không hợp lệ');
    }
    const laptopId = entry.laptopId.trim();
    const rawRate = entry.monthlyRentalCost;
    const monthlyRentalCost = rawRate == null || String(rawRate).trim() === '' ? null : Number(rawRate);
    if (overrides.has(laptopId)) {
      throw new LaptopRentalContractError('Một Laptop không thể khai báo giá riêng nhiều lần');
    }
    if (monthlyRentalCost !== null && (!Number.isFinite(monthlyRentalCost) || monthlyRentalCost <= 0)) {
      throw new LaptopRentalContractError('Giá thuê riêng của Laptop phải lớn hơn 0');
    }
    overrides.set(laptopId, monthlyRentalCost);
  }
  return overrides;
}

function normalizeTerms(value: Record<string, unknown>) {
  const monthlyRentalCost = Number(value.monthlyRentalCost);
  const rentalStartDate = typeof value.rentalStartDate === 'string' ? value.rentalStartDate : '';
  const rentalEndDate = typeof value.rentalEndDate === 'string' ? value.rentalEndDate : '';
  if (!Number.isFinite(monthlyRentalCost) || monthlyRentalCost <= 0) {
    throw new LaptopRentalContractError('Giá thuê hàng tháng phải lớn hơn 0');
  }
  if (
    !isValidDateOnly(rentalStartDate)
    || !isValidDateOnly(rentalEndDate)
    || rentalStartDate > rentalEndDate
  ) {
    throw new LaptopRentalContractError('Ngày bắt đầu hoặc ngày kết thúc thuê không hợp lệ');
  }
  return { monthlyRentalCost, rentalStartDate, rentalEndDate };
}

export class LaptopRentalContractRepository {
  constructor(private readonly database: SqlDatabase, private readonly workspaceId = 'legacy') {}

  async list(): Promise<LaptopRentalContract[]> {
    // Bulk-load contracts, assigned laptops, and model rates in 3 flat queries
    // instead of 1 + 2N per-contract queries (Cloudflare D1 Free Plan 50-query cap).
    const [contracts, allLaptops, allRates] = await Promise.all([
      this.database.all<ContractRow>(
        `SELECT id, contract_no AS contractNo,
                monthly_rental_cost AS monthlyRentalCost,
                rental_start_date AS rentalStartDate,
                rental_end_date AS rentalEndDate,
                created_at AS createdAt, updated_at AS updatedAt
         FROM laptop_rental_contracts
         WHERE workspace_id = ?
         ORDER BY contract_no`,
        [this.workspaceId]
      ),
      this.database.all<LaptopRow>(
        `SELECT id, serial_number AS serialNumber, model,
                monthly_rental_cost AS monthlyRentalCost,
                rental_price_override AS rentalPriceOverride,
                purchase_date AS purchaseDate, rental_end_date AS rentalEndDate,
                ownership_type AS ownershipType, rental_contract_id AS rentalContractId
         FROM laptops
         WHERE workspace_id = ? AND rental_contract_id IS NOT NULL
         ORDER BY serial_number`,
        [this.workspaceId]
      ),
      this.database.all<{ contractId: string; model: string; monthlyRentalCost: number }>(
        `SELECT contract_id AS contractId, model_name AS model, monthly_rental_cost AS monthlyRentalCost
         FROM laptop_rental_contract_model_rates
         WHERE workspace_id = ?
         ORDER BY model_name`,
        [this.workspaceId]
      )
    ]);

    const laptopsByContract = new Map<string, LaptopRow[]>();
    for (const laptop of allLaptops) {
      if (!laptop.rentalContractId) continue;
      const list = laptopsByContract.get(laptop.rentalContractId) || [];
      list.push(laptop);
      laptopsByContract.set(laptop.rentalContractId, list);
    }

    const ratesByContract = new Map<string, LaptopRentalModelRate[]>();
    for (const rate of allRates) {
      const list = ratesByContract.get(rate.contractId) || [];
      list.push({ model: rate.model, monthlyRentalCost: Number(rate.monthlyRentalCost) });
      ratesByContract.set(rate.contractId, list);
    }

    return contracts.map(contract =>
      this.assembleContract(
        contract,
        laptopsByContract.get(contract.id) || [],
        ratesByContract.get(contract.id) || []
      )
    );
  }

  async getLaptopIds(id: string): Promise<string[] | null> {
    const contract = await this.database.first<{ id: string }>(
      'SELECT id FROM laptop_rental_contracts WHERE id = ? AND workspace_id = ?',
      [id, this.workspaceId]
    );
    if (!contract) return null;
    const laptops = await this.database.all<{ id: string }>(
      'SELECT id FROM laptops WHERE rental_contract_id = ? AND workspace_id = ? ORDER BY id',
      [id, this.workspaceId]
    );
    return laptops.map(laptop => laptop.id);
  }

  async create(input: unknown): Promise<LaptopRentalContract> {
    if (!isRecord(input)) throw new LaptopRentalContractError('Thông tin hợp đồng thuê Laptop không hợp lệ');
    const contractNo = typeof input.contractNo === 'string' ? input.contractNo.trim() : '';
    if (!contractNo || contractNo.length > 100) {
      throw new LaptopRentalContractError('Contract No là bắt buộc và không được vượt quá 100 ký tự');
    }
    const terms = normalizeTerms(input);
    const laptopIds = normalizeIds(input.laptopIds, 'Laptop', true);
    if (!laptopIds.length) throw new LaptopRentalContractError('Cần chọn ít nhất một laptop cho hợp đồng');
    const modelRates = normalizeModelRates(input.modelRates ?? []);
    const overrides = normalizeOverrides(input.laptopPriceOverrides);
    if ([...overrides.keys()].some(id => !laptopIds.includes(id))) {
      throw new LaptopRentalContractError('Giá riêng chỉ được khai báo cho Laptop đã chọn vào hợp đồng');
    }
    const duplicate = await this.database.first<{ id: string }>(
      'SELECT id FROM laptop_rental_contracts WHERE workspace_id = ? AND contract_no = ?',
      [this.workspaceId, contractNo]
    );
    if (duplicate) throw new LaptopRentalContractError('Contract No đã được sử dụng', 409);

    const laptops = await this.getLaptops(laptopIds);
    if (laptops.length !== laptopIds.length) {
      throw new LaptopRentalContractError('Một hoặc nhiều laptop đã bị xóa hoặc không tồn tại');
    }
    if (laptops.some(laptop => laptop.ownershipType !== 'RENTED')) {
      throw new LaptopRentalContractError('Chỉ có thể gán laptop đang thuê vào hợp đồng thuê');
    }
    if (laptops.some(laptop =>
      laptop.rentalContractId
      && laptop.purchaseDate
      && terms.rentalStartDate < String(laptop.purchaseDate).slice(0, 10)
    )) {
      throw new LaptopRentalContractError('Ngày bắt đầu hợp đồng mới không được trước ngày bắt đầu hợp đồng hiện tại');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const statements: SqlStatement[] = [{
      sql: `INSERT INTO laptop_rental_contracts
              (id, contract_no, monthly_rental_cost, rental_start_date, rental_end_date,
               workspace_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      values: [
        id, contractNo, terms.monthlyRentalCost, terms.rentalStartDate, terms.rentalEndDate,
        this.workspaceId, now, now
      ]
    }];
    statements.push(...this.modelRateStatements(id, modelRates, now));
    for (const laptop of laptops) {
      const price = resolveLaptopRentalPrice(
        laptop.model,
        terms.monthlyRentalCost,
        modelRates,
        overrides.get(laptop.id) ?? null
      );
      statements.push({
        sql: `UPDATE laptops
              SET ownership_type = 'RENTED', rental_contract_id = ?, contract_no = ?,
                  purchase_date = ?, monthly_rental_cost = ?, rental_price_override = ?,
                  rental_end_date = ?, updated_at = ?
              WHERE id = ? AND workspace_id = ?`,
        values: [
          id, contractNo, terms.rentalStartDate, price.monthlyRentalCost,
          Number(price.rentalPriceOverride), terms.rentalEndDate, now, laptop.id, this.workspaceId
        ]
      });
    }
    try {
      await this.database.batch(statements);
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
        throw new LaptopRentalContractError('Contract No đã được sử dụng', 409);
      }
      throw error;
    }
    const created = await this.getById(id);
    if (!created) throw new Error('Không thể tải hợp đồng vừa tạo');
    return created;
  }

  async update(id: string, input: unknown): Promise<LaptopRentalContract> {
    if (!isRecord(input)) throw new LaptopRentalContractError('Thông tin hợp đồng thuê Laptop không hợp lệ');
    const terms = normalizeTerms(input);
    const addLaptopIds = normalizeIds(input.addLaptopIds ?? [], 'Laptop cần thêm');
    const removeLaptopIds = normalizeIds(input.removeLaptopIds ?? [], 'Laptop cần gỡ');
    if (addLaptopIds.some(laptopId => removeLaptopIds.includes(laptopId))) {
      throw new LaptopRentalContractError('Không thể vừa thêm vừa gỡ cùng một Laptop');
    }
    const overrides = normalizeOverrides(input.laptopPriceOverrides);
    const contract = await this.database.first<ContractRow>(
      `SELECT id, contract_no AS contractNo,
              monthly_rental_cost AS monthlyRentalCost,
              rental_start_date AS rentalStartDate,
              rental_end_date AS rentalEndDate,
              created_at AS createdAt, updated_at AS updatedAt
       FROM laptop_rental_contracts WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!contract) throw new LaptopRentalContractError('Không tìm thấy hợp đồng thuê Laptop', 404);

    const currentLaptops = await this.getLaptopsByContract(id);
    const currentIds = new Set(currentLaptops.map(laptop => laptop.id));
    if (removeLaptopIds.some(laptopId => !currentIds.has(laptopId))) {
      throw new LaptopRentalContractError('Chỉ có thể gỡ Laptop đang thuộc hợp đồng này');
    }
    if (addLaptopIds.some(laptopId => currentIds.has(laptopId))) {
      throw new LaptopRentalContractError('Laptop đã thuộc hợp đồng này');
    }
    const addedLaptops = await this.getLaptops(addLaptopIds);
    if (addedLaptops.length !== addLaptopIds.length) {
      throw new LaptopRentalContractError('Một hoặc nhiều Laptop cần thêm không tồn tại');
    }
    if (addedLaptops.some(laptop => laptop.ownershipType !== 'RENTED' || laptop.rentalContractId)) {
      throw new LaptopRentalContractError('Chỉ có thể thêm Laptop đang thuê và chưa thuộc hợp đồng nào');
    }

    const modelRates = input.modelRates === undefined
      ? await this.getModelRates(id)
      : normalizeModelRates(input.modelRates);
    const retainedLaptops = currentLaptops.filter(laptop => !removeLaptopIds.includes(laptop.id));
    const contractLaptops = [...retainedLaptops, ...addedLaptops];
    const contractIds = new Set(contractLaptops.map(laptop => laptop.id));
    if ([...overrides.keys()].some(laptopId => !contractIds.has(laptopId))) {
      throw new LaptopRentalContractError('Giá riêng chỉ được khai báo cho Laptop đang thuộc hợp đồng này');
    }

    const now = new Date().toISOString();
    const statements: SqlStatement[] = [{
      sql: `UPDATE laptop_rental_contracts
            SET monthly_rental_cost = ?, rental_start_date = ?, rental_end_date = ?, updated_at = ?
            WHERE id = ? AND workspace_id = ?`,
      values: [
        terms.monthlyRentalCost, terms.rentalStartDate, terms.rentalEndDate, now,
        id, this.workspaceId
      ]
    }, {
      sql: 'DELETE FROM laptop_rental_contract_model_rates WHERE contract_id = ? AND workspace_id = ?',
      values: [id, this.workspaceId]
    }, ...this.modelRateStatements(id, modelRates, now)];

    for (const laptop of contractLaptops) {
      const requestedOverride = overrides.get(laptop.id);
      const overrideRate = overrides.has(laptop.id)
        ? requestedOverride ?? null
        : laptop.rentalPriceOverride
          ? Number(laptop.monthlyRentalCost)
          : null;
      const price = resolveLaptopRentalPrice(
        laptop.model,
        terms.monthlyRentalCost,
        modelRates,
        overrideRate
      );
      statements.push({
        sql: `UPDATE laptops
              SET ownership_type = 'RENTED', rental_contract_id = ?, contract_no = ?,
                  purchase_date = ?, monthly_rental_cost = ?, rental_price_override = ?,
                  rental_end_date = ?, updated_at = ?
              WHERE id = ? AND workspace_id = ?`,
        values: [
          id, contract.contractNo, terms.rentalStartDate, price.monthlyRentalCost,
          Number(price.rentalPriceOverride), terms.rentalEndDate, now, laptop.id, this.workspaceId
        ]
      });
    }
    for (const laptopId of removeLaptopIds) {
      statements.push({
        sql: `UPDATE laptops
              SET rental_contract_id = NULL, contract_no = '', updated_at = ?
              WHERE id = ? AND workspace_id = ? AND rental_contract_id = ?`,
        values: [now, laptopId, this.workspaceId, id]
      });
    }
    await this.database.batch(statements);
    const updated = await this.getById(id);
    if (!updated) throw new Error('Không thể tải hợp đồng vừa cập nhật');
    return updated;
  }

  private async getById(id: string): Promise<LaptopRentalContract | null> {
    const contract = await this.database.first<ContractRow>(
      `SELECT id, contract_no AS contractNo,
              monthly_rental_cost AS monthlyRentalCost,
              rental_start_date AS rentalStartDate,
              rental_end_date AS rentalEndDate,
              created_at AS createdAt, updated_at AS updatedAt
       FROM laptop_rental_contracts WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return contract ? this.getContract(contract) : null;
  }

  private async getContract(contract: ContractRow): Promise<LaptopRentalContract> {
    const [laptops, modelRates] = await Promise.all([
      this.getLaptopsByContract(contract.id),
      this.getModelRates(contract.id)
    ]);
    return this.assembleContract(contract, laptops, modelRates);
  }

  private assembleContract(
    contract: ContractRow,
    laptops: LaptopRow[],
    modelRates: LaptopRentalModelRate[]
  ): LaptopRentalContract {
    const hasInconsistentLaptopTerms = !contract.monthlyRentalCost
      || !contract.rentalStartDate
      || !contract.rentalEndDate
      || laptops.some(laptop => {
        const price = resolveLaptopRentalPrice(
          laptop.model,
          Number(contract.monthlyRentalCost),
          modelRates,
          null
        ).monthlyRentalCost;
        return String(laptop.purchaseDate || '').slice(0, 10) !== String(contract.rentalStartDate).slice(0, 10)
          || String(laptop.rentalEndDate || '').slice(0, 10) !== String(contract.rentalEndDate).slice(0, 10)
          || (!laptop.rentalPriceOverride && Number(laptop.monthlyRentalCost) !== Number(price));
      });
    return {
      ...contract,
      monthlyRentalCost: Number(contract.monthlyRentalCost),
      laptops: laptops.map(laptop => ({
        id: laptop.id,
        serialNumber: laptop.serialNumber,
        model: laptop.model || '',
        monthlyRentalCost: laptop.monthlyRentalCost ?? 0,
        rentalPriceOverride: Boolean(laptop.rentalPriceOverride),
        purchaseDate: laptop.purchaseDate || '',
        rentalEndDate: laptop.rentalEndDate || ''
      })),
      modelRates,
      hasInconsistentLaptopTerms
    };
  }

  private getLaptops(ids: string[]): Promise<LaptopRow[]> {
    if (!ids.length) return Promise.resolve([]);
    return this.database.all<LaptopRow>(
      `SELECT id, serial_number AS serialNumber, model,
              monthly_rental_cost AS monthlyRentalCost,
              rental_price_override AS rentalPriceOverride,
              purchase_date AS purchaseDate, rental_end_date AS rentalEndDate,
              ownership_type AS ownershipType, rental_contract_id AS rentalContractId
       FROM laptops
       WHERE workspace_id = ? AND id IN (${ids.map(() => '?').join(', ')})
       ORDER BY id`,
      [this.workspaceId, ...ids]
    );
  }

  private getLaptopsByContract(id: string): Promise<LaptopRow[]> {
    return this.database.all<LaptopRow>(
      `SELECT id, serial_number AS serialNumber, model,
              monthly_rental_cost AS monthlyRentalCost,
              rental_price_override AS rentalPriceOverride,
              purchase_date AS purchaseDate, rental_end_date AS rentalEndDate,
              ownership_type AS ownershipType, rental_contract_id AS rentalContractId
       FROM laptops
       WHERE rental_contract_id = ? AND workspace_id = ?
       ORDER BY serial_number`,
      [id, this.workspaceId]
    );
  }

  private async getModelRates(id: string): Promise<LaptopRentalModelRate[]> {
    const rates = await this.database.all<{
      model: string;
      monthlyRentalCost: number;
    }>(
      `SELECT model_name AS model, monthly_rental_cost AS monthlyRentalCost
       FROM laptop_rental_contract_model_rates
       WHERE contract_id = ? AND workspace_id = ?
       ORDER BY model_name`,
      [id, this.workspaceId]
    );
    return rates.map(rate => ({ ...rate, monthlyRentalCost: Number(rate.monthlyRentalCost) }));
  }

  private modelRateStatements(
    contractId: string,
    modelRates: LaptopRentalModelRate[],
    now: string
  ): SqlStatement[] {
    return modelRates.map(rate => ({
      sql: `INSERT INTO laptop_rental_contract_model_rates
              (id, contract_id, model_name, monthly_rental_cost, workspace_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      values: [
        crypto.randomUUID(), contractId, rate.model, rate.monthlyRentalCost,
        this.workspaceId, now, now
      ]
    }));
  }
}
