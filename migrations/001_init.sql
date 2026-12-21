create table if not exists settings (
  id integer primary key,
  anchor_delivery_date date not null,
  order_minimum_cents integer not null default 8500,
  delivery_minimum_orders integer not null default 5
);

create table if not exists menu_items (
  id text primary key,
  category text not null,
  name text not null,
  price_cents integer not null,
  available boolean not null default true,
  sort_order integer not null
);

create table if not exists orders (
  id text primary key,
  order_number text not null unique,
  delivery_date date not null,
  full_name text not null,
  email text not null,
  phone text not null,
  street text not null,
  city text not null,
  state text not null,
  zip text not null,
  notes text not null default '',
  estimated_total_cents integer not null,
  created_at timestamptz not null default now()
);

create table if not exists order_items (
  id text primary key,
  order_id text not null references orders(id),
  item_id text not null,
  item_name text not null,
  category text not null,
  price_cents integer not null,
  pounds integer not null,
  line_total_cents integer not null
);

create table if not exists admin_sessions (
  id text primary key,
  expires_at timestamptz not null
);

create table if not exists app_secrets (
  name text primary key,
  value text not null
);

create table if not exists rate_events (
  id bigserial primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);

create index if not exists orders_delivery_date_idx on orders (delivery_date);
create index if not exists order_items_order_id_idx on order_items (order_id);
create index if not exists rate_events_bucket_idx on rate_events (bucket, created_at);
create index if not exists admin_sessions_expires_idx on admin_sessions (expires_at);

insert into settings (id, anchor_delivery_date, order_minimum_cents, delivery_minimum_orders)
values (1, '2027-01-07', 8500, 5)
on conflict (id) do nothing;

insert into menu_items (id, category, name, price_cents, available, sort_order) values
  ('ribeye', 'Beef', 'Ribeye', 2949, true, 1),
  ('ny-strip', 'Beef', 'NY Strip', 2349, true, 2),
  ('filet-mignon', 'Beef', 'Filet Mignon', 3349, true, 3),
  ('sirloin-steak', 'Beef', 'Sirloin Steak', 1749, true, 4),
  ('tenderized-round-steak', 'Beef', 'Tenderized Round Steak', 1149, true, 5),
  ('picanha', 'Beef', 'Picanha', 1949, true, 6),
  ('tri-tip', 'Beef', 'Tri Tip', 1949, true, 7),
  ('flank-steak', 'Beef', 'Flank Steak', 1699, true, 8),
  ('chuck-roast', 'Beef', 'Chuck Roast', 1199, true, 9),
  ('rump-roast', 'Beef', 'Rump Roast', 1149, true, 10),
  ('brisket', 'Beef', 'Brisket', 1099, true, 11),
  ('stew-meat', 'Beef', 'Stew Meat', 1149, true, 12),
  ('short-ribs', 'Beef', 'Short Ribs', 1149, true, 13),
  ('ground-round', 'Beef', 'Ground Round (lean)', 1049, true, 14),
  ('ground-beef-85-15', 'Beef', 'Ground Beef (85/15)', 999, true, 15),
  ('health-burger', 'Beef', 'Health Burger (organ blend)', 1049, true, 16),
  ('pork-chops', 'Pork', 'Pork Chops', 849, true, 17),
  ('pork-steak', 'Pork', 'Pork Steak', 849, true, 18),
  ('bacon', 'Pork', 'Bacon', 1249, true, 19),
  ('pork-tenderloin', 'Pork', 'Pork Tenderloin', 1149, true, 20),
  ('pork-butt', 'Pork', 'Pork Butt', 749, true, 21),
  ('mild-sausage', 'Pork', 'Mild Sausage', 849, true, 22),
  ('maple-sausage', 'Pork', 'Maple Sausage', 849, true, 23),
  ('hot-sausage', 'Pork', 'Hot Sausage', 849, true, 24),
  ('chorizo-sausage', 'Pork', 'Chorizo Sausage', 849, true, 25),
  ('ham-slices', 'Pork', 'Ham Slices (Steaks)', 749, true, 26),
  ('holiday-ham', 'Pork', 'Holiday Ham', 749, true, 27),
  ('ham-hocks', 'Pork', 'Ham Hocks', 629, true, 28),
  ('whole-pork-belly', 'Pork', 'Whole Pork Belly', 1049, true, 29),
  ('whole-chicken', 'Chicken', 'Whole Chicken', 699, true, 30),
  ('chicken-breast', 'Chicken', 'Chicken Breast', 999, true, 31),
  ('chicken-thigh', 'Chicken', 'Chicken Thigh', 749, true, 32),
  ('chicken-legs', 'Chicken', 'Chicken Legs', 699, true, 33),
  ('chicken-wings', 'Chicken', 'Chicken Wings', 599, true, 34),
  ('chicken-feet', 'Chicken', 'Chicken Feet', 300, true, 35),
  ('raw-dog-food-blend', 'Pet / Raw Dog Food', 'Raw Dog Food Blend', 699, true, 36)
on conflict (id) do nothing;
