-- Add reservation lifecycle events to the inventory movement ledger.
ALTER TYPE "InventoryMovementType" ADD VALUE 'RESERVATION';
ALTER TYPE "InventoryMovementType" ADD VALUE 'RESERVATION_RELEASE';