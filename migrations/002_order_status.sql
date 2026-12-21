alter table orders add column if not exists status text not null default 'pending_review';
alter table orders add column if not exists admin_note text not null default '';

create index if not exists orders_delivery_status_idx on orders (delivery_date, status);
