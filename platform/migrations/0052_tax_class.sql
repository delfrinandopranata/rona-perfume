-- The start page asks which tax classes the products use. With this it reads each class once, not every product.
CREATE INDEX sku_tax ON sku(entity,tax_class);
