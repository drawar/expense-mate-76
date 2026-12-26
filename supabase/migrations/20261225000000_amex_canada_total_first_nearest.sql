-- Reconcile Amex Canada points with statements.
--
-- Amex Canada statements round each line once: points = round(amount * total_multiplier).
-- Rules added after 20251222210000 (Bonvoy) and catalog-keyed rules (Cobalt, Gold, Platinum)
-- still used the "standard" method (round base + round bonus separately), which is off by 1
-- on ~20-50% of amounts, e.g. Equinox $304.50 @2x: floor = 608, statement = 609;
-- Equinox $152.25 @2x: standard = 304, statement = 305; Apple $1.44 @2x: standard = 2, statement = 3.
-- Bonvoy additionally used "floor" points rounding; statements round half up ("nearest").

UPDATE reward_rules
SET calculation_method = 'total_first',
    points_rounding_strategy = 'nearest',
    updated_at = NOW()
WHERE card_catalog_id IN (
        SELECT id FROM card_catalog WHERE issuer = 'American Express' AND region = 'CA'
      )
  AND bonus_multiplier > 0
  AND (calculation_method = 'standard' OR calculation_method IS NULL);
