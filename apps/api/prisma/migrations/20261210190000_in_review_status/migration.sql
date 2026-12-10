-- Devices waiting for a technician to decide ("En evaluacion", imported rows without a status).
ALTER TYPE "DeviceStatus" ADD VALUE 'IN_REVIEW';
