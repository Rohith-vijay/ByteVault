-- Runs once, the first time the Postgres volume is created.
-- Database-per-service: each microservice owns exactly one database.
CREATE DATABASE identity_db;
CREATE DATABASE product_db;
CREATE DATABASE cart_db;
CREATE DATABASE order_db;
CREATE DATABASE payment_db;
CREATE DATABASE fulfillment_db;
