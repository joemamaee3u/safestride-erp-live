# IER Outdoor ERP

IER is a fictional camping and outdoor gear retailer built for a live mini-ERP class demonstration.

The application connects React and TypeScript workflows to a Supabase PostgreSQL database. Vercel deploys the live site. It includes a customer storefront and ERP modules for point of sale, orders, returns, inventory, barcode operations, production, purchasing, MRP, finance, reports, and settings.

## Business and locations

IER sells camping, hiking, apparel, hydration, lighting, and outdoor accessories. Inventory is tracked at three locations:

- Provo Trail Lab
- Salt Lake Showroom
- Utah Fulfillment Hub

The dashboard’s Outdoor Readiness measure shows how many active outdoor product styles have sellable inventory or enough components to build one at a retail location.

## Development

Install dependencies and start the development server:

```sh
npm install
npm run dev
```

Build the application with `npm run build`. The project uses `npm test` for its Vitest suite.

## Deployment and data

- GitHub repository: `joemamaee3u/safestride-erp-live`
- Hosting: Vercel
- Database and authentication: Supabase

Database changes are stored as SQL migrations in `supabase/migrations`. Apply new migrations to the connected Supabase project before relying on new database fields or functions.
