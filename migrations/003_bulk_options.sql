alter table menu_items add column if not exists unit text not null default 'lb';
alter table order_items add column if not exists unit text not null default 'lb';

insert into menu_items (id, category, name, price_cents, available, sort_order, unit) values
  ('bulk-10lb-ground-beef', 'Bulk Options', '10 lb Ground Beef', 10000, true, 37, 'each'),
  ('bulk-10-whole-chickens', 'Bulk Options', '10 Whole Chickens', 20000, true, 38, 'each'),
  ('bulk-10lb-lean-ground-beef', 'Bulk Options', '10 lb Lean Ground Beef', 10500, true, 39, 'each')
on conflict (id) do nothing;
