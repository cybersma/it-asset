INSERT INTO laptop_rental_contracts (
  id, contract_no, monthly_rental_cost, rental_start_date, rental_end_date,
  workspace_id, created_at, updated_at
)
SELECT
  lower(hex(randomblob(16))), trim(laptop.contract_no), laptop.monthly_rental_cost,
  laptop.purchase_date, laptop.rental_end_date, laptop.workspace_id,
  laptop.created_at, laptop.updated_at
FROM laptops laptop
WHERE laptop.ownership_type = 'RENTED'
  AND trim(COALESCE(laptop.contract_no, '')) <> ''
  AND laptop.monthly_rental_cost > 0
  AND trim(COALESCE(laptop.purchase_date, '')) <> ''
  AND trim(COALESCE(laptop.rental_end_date, '')) <> ''
  AND NOT EXISTS (
    SELECT 1
    FROM laptops earlier
    WHERE earlier.workspace_id = laptop.workspace_id
      AND trim(earlier.contract_no) = trim(laptop.contract_no)
      AND earlier.ownership_type = 'RENTED'
      AND earlier.monthly_rental_cost > 0
      AND trim(COALESCE(earlier.purchase_date, '')) <> ''
      AND trim(COALESCE(earlier.rental_end_date, '')) <> ''
      AND earlier.id < laptop.id
  );

UPDATE laptops
SET rental_contract_id = (
  SELECT contract.id
  FROM laptop_rental_contracts contract
  WHERE contract.workspace_id = laptops.workspace_id
    AND contract.contract_no = trim(laptops.contract_no)
),
contract_no = trim(contract_no)
WHERE ownership_type = 'RENTED'
  AND trim(COALESCE(contract_no, '')) <> ''
  AND rental_contract_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM laptop_rental_contracts contract
    WHERE contract.workspace_id = laptops.workspace_id
      AND contract.contract_no = trim(laptops.contract_no)
  );

UPDATE app_meta SET value = '10' WHERE key = 'schema_version';
