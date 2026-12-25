BEGIN;
CREATE TABLE listing_seed (
  id integer PRIMARY KEY,
  price integer NOT NULL,
  bedrooms integer NOT NULL,
  city text NOT NULL,
  status text NOT NULL CHECK (status IN ('active','pending','delisted'))
);
INSERT INTO listing_seed
SELECT i+1, i*100000, i%5, CASE WHEN i%2=0 THEN 'Bay' ELSE 'Vale' END,
  CASE i%5 WHEN 4 THEN 'delisted' WHEN 3 THEN 'pending' ELSE 'active' END
FROM generate_series(0,19) AS i;
CREATE TABLE listings (
  namespace text NOT NULL,
  LIKE listing_seed INCLUDING CONSTRAINTS,
  PRIMARY KEY (namespace,id)
);
COMMIT;
