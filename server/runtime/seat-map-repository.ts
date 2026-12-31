import type { SeatMap, SeatMapLabel } from '../../src/types.js';
import type { SqlDatabase } from './sql-database.js';

export class SeatMapError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
    this.name = 'SeatMapError';
  }
}

interface SeatMapRow {
  id: string;
  companyId: string;
  floor: string;
  rows: number;
  columns: number;
  seatCellsJson: string;
  seatSpansJson: string;
  mapLabelsJson: string;
  assignmentsJson: string;
  pcAssignmentsJson: string;
  createdAt: string;
  updatedAt: string;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toSeatMap(row: SeatMapRow): SeatMap {
  return {
    id: row.id,
    companyId: row.companyId,
    floor: row.floor,
    rows: Number(row.rows),
    columns: Number(row.columns),
    seatCells: parseJson<string[]>(row.seatCellsJson, []),
    seatSpans: parseJson<Record<string, 'horizontal' | 'vertical'>>(row.seatSpansJson, {}),
    mapLabels: parseJson<SeatMapLabel[]>(row.mapLabelsJson, []),
    assignments: parseJson<Record<string, string>>(row.assignmentsJson, {}),
    pcAssignments: parseJson<Record<string, string>>(row.pcAssignmentsJson, {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export class SeatMapRepository {
  constructor(
    private readonly database: SqlDatabase,
    private readonly workspaceId = 'legacy'
  ) {}

  async list(): Promise<SeatMap[]> {
    const rows = await this.database.all<SeatMapRow>(
      `SELECT
         id,
         company_id AS companyId,
         floor,
         rows,
         columns,
         seat_cells_json AS seatCellsJson,
         seat_spans_json AS seatSpansJson,
         map_labels_json AS mapLabelsJson,
         assignments_json AS assignmentsJson,
         pc_assignments_json AS pcAssignmentsJson,
         created_at AS createdAt,
         updated_at AS updatedAt
       FROM seat_maps
       WHERE workspace_id = ?
       ORDER BY company_id ASC, lower(floor) ASC`,
      [this.workspaceId]
    );
    return rows.map(toSeatMap);
  }

  async getById(id: string): Promise<SeatMap | null> {
    const row = await this.database.first<SeatMapRow>(
      `SELECT
         id,
         company_id AS companyId,
         floor,
         rows,
         columns,
         seat_cells_json AS seatCellsJson,
         seat_spans_json AS seatSpansJson,
         map_labels_json AS mapLabelsJson,
         assignments_json AS assignmentsJson,
         pc_assignments_json AS pcAssignmentsJson,
         created_at AS createdAt,
         updated_at AS updatedAt
       FROM seat_maps
       WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return row ? toSeatMap(row) : null;
  }

  async create(input: { companyId: string; floor: string; rows: number; columns: number }): Promise<SeatMap> {
    const company = await this.database.first<{ id: string }>(
      `SELECT id FROM companies WHERE id = ? AND workspace_id = ?`,
      [input.companyId, this.workspaceId]
    );
    if (!company) throw new SeatMapError('Công ty không tồn tại trong workspace hiện tại');

    const floor = input.floor.trim();
    if (!floor || floor.length > 80) throw new SeatMapError('Tên tầng không hợp lệ');
    if (!Number.isInteger(input.rows) || input.rows < 1 || input.rows > 50 || !Number.isInteger(input.columns) || input.columns < 1 || input.columns > 50) {
      throw new SeatMapError('Kích thước lưới phải nằm trong khoảng 1–50');
    }

    const dup = await this.database.first<{ id: string }>(
      `SELECT id FROM seat_maps WHERE workspace_id = ? AND company_id = ? AND lower(floor) = ?`,
      [this.workspaceId, input.companyId, floor.toLowerCase()]
    );
    if (dup) throw new SeatMapError('Tầng này đã có sơ đồ chỗ ngồi', 409);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await this.database.run(
      `INSERT INTO seat_maps
        (id, workspace_id, company_id, floor, rows, columns,
         seat_cells_json, seat_spans_json, map_labels_json, assignments_json, pc_assignments_json,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, '[]', '{}', '[]', '{}', '{}', ?, ?)`,
      [id, this.workspaceId, input.companyId, floor, input.rows, input.columns, now, now]
    );
    const created = await this.getById(id);
    if (!created) throw new Error('Could not load created seat map');
    return created;
  }

  async save(input: {
    id: string;
    companyId: string;
    floor: string;
    rows: number;
    columns: number;
    seatCells: string[];
    seatSpans: Record<string, 'horizontal' | 'vertical'>;
    mapLabels: SeatMapLabel[];
    assignments: Record<string, string>;
    pcAssignments: Record<string, string>;
  }): Promise<SeatMap> {
    const existing = await this.getById(input.id);
    if (!existing) throw new SeatMapError('Không tìm thấy sơ đồ chỗ ngồi', 404);

    const floor = input.floor.trim();
    if (!floor || floor.length > 80) throw new SeatMapError('Tên tầng không hợp lệ');
    if (!Number.isInteger(input.rows) || input.rows < 1 || input.rows > 50 || !Number.isInteger(input.columns) || input.columns < 1 || input.columns > 50) {
      throw new SeatMapError('Kích thước lưới phải nằm trong khoảng 1–50');
    }

    const dup = await this.database.first<{ id: string }>(
      `SELECT id FROM seat_maps WHERE workspace_id = ? AND company_id = ? AND lower(floor) = ? AND id <> ?`,
      [this.workspaceId, input.companyId, floor.toLowerCase(), input.id]
    );
    if (dup) throw new SeatMapError('Tầng này đã có sơ đồ chỗ ngồi', 409);

    const now = new Date().toISOString();
    await this.database.run(
      `UPDATE seat_maps
       SET company_id = ?, floor = ?, rows = ?, columns = ?,
           seat_cells_json = ?, seat_spans_json = ?, map_labels_json = ?,
           assignments_json = ?, pc_assignments_json = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        input.companyId,
        floor,
        input.rows,
        input.columns,
        JSON.stringify(input.seatCells),
        JSON.stringify(input.seatSpans),
        JSON.stringify(input.mapLabels),
        JSON.stringify(input.assignments),
        JSON.stringify(input.pcAssignments),
        now,
        input.id,
        this.workspaceId
      ]
    );
    const updated = await this.getById(input.id);
    if (!updated) throw new Error('Could not load saved seat map');
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.database.run(
      `DELETE FROM seat_maps WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return result.changes > 0;
  }
}
