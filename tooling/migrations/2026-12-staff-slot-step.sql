-- Aplicar uma vez, antes de publicar a versão com a grade individual.
ALTER TABLE business_hours ADD COLUMN slot_step_min INTEGER CHECK (slot_step_min BETWEEN 5 AND 120);
