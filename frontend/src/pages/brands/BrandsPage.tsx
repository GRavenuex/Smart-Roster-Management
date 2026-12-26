import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Eye, Pencil, Plus, Search, X } from 'lucide-react';
import { archiveBrand, listBrands } from '@/services/brandService';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/context/ToastContext';
import type { ApiPaginationMeta, Brand } from '@/types';
import {
  ActiveBadge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  ResourceTypeBadge,
} from '@/components/common';
import { Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { BrandFormModal } from './BrandFormModal';

export function BrandsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [brands, setBrands] = useState<Brand[]>([]);
  const [meta, setMeta] = useState<ApiPaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [resourceFilter, setResourceFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Brand | null>(null);
  const [archiving, setArchiving] = useState<Brand | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setEditing(null);
      setModalOpen(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listBrands({
        search: debouncedSearch,
        resource_type: resourceFilter,
        status: statusFilter,
        page,
        limit: 20,
      });
      setBrands(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load brands.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, resourceFilter, statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const hasFilters = Boolean(search || resourceFilter || statusFilter);
  const clearFilters = () => {
    setSearch('');
    setResourceFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const confirmArchive = async () => {
    if (!archiving) return;
    setArchiveBusy(true);
    try {
      await archiveBrand(archiving.id);
      toast.success('Brand archived', `${archiving.name} is now inactive.`);
      setArchiving(null);
      load();
    } catch (err) {
      toast.error(
        'Failed to archive brand',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Brands"
        description="Manage client D2C brands, staffing classifications, and linked operational processes."
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Brand
          </Button>
        }
      />

      <Card className="mb-4 p-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by brand name, code, or industry..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={resourceFilter}
              onChange={(e) => {
                setResourceFilter(e.target.value);
                setPage(1);
              }}
              className="w-44"
              aria-label="Filter by resource type"
            >
              <option value="">All Resource Types</option>
              <option value="Single Resource">Single Resource</option>
              <option value="Multi Resource">Multi Resource</option>
              <option value="Unassigned">Unassigned</option>
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
              aria-label="Filter by status"
            >
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Archived</option>
            </Select>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState label="Loading brands..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : brands.length === 0 ? (
        <EmptyState
          title="No brands found"
          description={
            hasFilters
              ? 'No brands match your active filters.'
              : 'Add a client D2C brand to begin configuring processes and staffing.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Brand
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Brand ID</th>
                  <th className="px-4 py-2.5">Brand Name</th>
                  <th className="px-4 py-2.5">Industry</th>
                  <th className="px-4 py-2.5 text-center">Employees</th>
                  <th className="px-4 py-2.5 text-center">Processes</th>
                  <th className="px-4 py-2.5">Resource Type</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {brands.map((brand) => (
                  <tr key={brand.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                      {brand.brand_code}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      <Link
                        to={`/brands/${brand.id}`}
                        className="hover:text-primary"
                      >
                        {brand.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {brand.industry}
                    </td>
                    <td className="px-4 py-2.5 text-center font-medium text-foreground">
                      {brand.assigned_employee_count ?? 0}
                    </td>
                    <td className="px-4 py-2.5 text-center font-medium text-foreground">
                      {brand.assigned_process_count ?? 0}
                    </td>
                    <td className="px-4 py-2.5">
                      <ResourceTypeBadge type={brand.resource_type} />
                    </td>
                    <td className="px-4 py-2.5">
                      <ActiveBadge active={brand.is_active} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button asChild variant="ghost" size="icon" title="View brand">
                          <Link
                            to={`/brands/${brand.id}`}
                            aria-label={`View ${brand.name}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Edit brand"
                          aria-label={`Edit ${brand.name}`}
                          onClick={() => {
                            setEditing(brand);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {brand.is_active && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Archive brand"
                            aria-label={`Archive ${brand.name}`}
                            className="hover:text-destructive"
                            onClick={() => setArchiving(brand)}
                          >
                            <Archive className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={meta} onPageChange={setPage} />
        </Card>
      )}

      <BrandFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        brand={editing}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => !open && setArchiving(null)}
        title={`Archive ${archiving?.name || 'brand'}?`}
        description="This marks the brand as inactive while preserving historical assignments and rules."
        confirmLabel="Archive Brand"
        loading={archiveBusy}
        onConfirm={confirmArchive}
      />
    </div>
  );
}
