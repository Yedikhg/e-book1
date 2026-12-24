-- Public mode is permitted only after a fresh, explicitly marked demo seed.
CREATE TABLE deployment_identity (
  singleton BOOLEAN PRIMARY KEY CHECK(singleton),
  mode TEXT NOT NULL CHECK(mode='demo')
);
