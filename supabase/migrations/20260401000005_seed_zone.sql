-- Seed a default pilot zone (2-mile radius approximation as polygon, centered on origin)
-- Replace coordinates with actual campus coordinates at launch
insert into zones (id, name, polygon, active)
values (
  '00000000-0000-0000-0000-000000000001',
  'Pilot Zone Alpha',
  ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[-97.7431,30.2672],[-97.7431,30.2964],[-97.7040,30.2964],[-97.7040,30.2672],[-97.7431,30.2672]]]}'),
  true
);
