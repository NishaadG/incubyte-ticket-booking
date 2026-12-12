-- Runs once, when the container's data volume is first created.
-- The test database is kept separate from development; its name ends in _test,
-- which the test setup requires before it will empty any tables (ASSUMPTIONS #22).
CREATE DATABASE ticket_booking_test;
