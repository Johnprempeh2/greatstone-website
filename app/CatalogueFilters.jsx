'use client';

import { shopHref } from '../src/lib/shop-search.mjs';
import { useState } from 'react';

const platforms = ['.NET', 'Java', 'C++', 'Python', 'Android', 'JasperReports', 'Reporting Services', 'SharePoint'];

export default function CatalogueFilters({ vendors, categories, filters }) {
  const [open, setOpen] = useState(false);
  const active = [filters.vendor, filters.platform, filters.category].filter(Boolean).length;
  return <><button className="st-filterbtn" type="button" aria-expanded={open} aria-controls="st-facets" onClick={() => setOpen((value) => !value)}>Filters{active ? ' (' + active + ')' : ''}</button>
    <aside id="st-facets" className={'st-facets' + (open ? ' open' : '')} aria-label="Filters">
      <div className="st-facet"><div className="st-facet-head"><h2>Vendor</h2><a className="st-clear" href={shopHref({ q: filters.q, sort: filters.sort })}>Clear filters</a></div><div className="st-pills">{vendors.map((vendor) => <a key={vendor.id} className={'st-pill' + (filters.vendor === vendor.slug ? ' on' : '')} aria-current={filters.vendor === vendor.slug ? 'page' : undefined} href={filters.q || filters.platform || filters.category || filters.usecase || filters.sort && filters.sort !== 'featured' ? shopHref(filters, { vendor: filters.vendor === vendor.slug ? '' : vendor.slug }) : filters.vendor === vendor.slug ? '/shop' : '/shop/' + encodeURIComponent(vendor.slug)}>{vendor.name}</a>)}</div></div>
      <div className="st-facet"><h2>Platform</h2><div className="st-pills">{platforms.map((platform) => <a key={platform} className={'st-pill' + (filters.platform === platform ? ' on' : '')} href={shopHref(filters, { platform: filters.platform === platform ? '' : platform })}>{platform}</a>)}</div></div>
      <div className="st-facet"><h2>Category</h2><div className="st-pills">{categories.map((category) => <a key={category.id} className={'st-pill' + (filters.category === category.slug ? ' on' : '')} href={shopHref(filters, { category: filters.category === category.slug ? '' : category.slug })}>{category.name}</a>)}</div></div>
    </aside></>;
}
