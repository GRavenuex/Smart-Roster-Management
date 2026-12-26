import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { FormField } from '@/components/common';
import { createBrand, updateBrand } from '@/services/brandService';
import { useToast } from '@/context/ToastContext';
import type { Brand } from '@/types';

const brandSchema = z.object({
  brand_code: z.string().trim().min(2, 'Brand code is required.').max(30),
  name: z.string().trim().min(2, 'Brand name is required.').max(120),
  industry: z.string().trim().min(2, 'Industry/category is required.').max(100),
  description: z.string().max(1000),
  is_active: z.enum(['active', 'inactive']),
});

type BrandFormValues = z.infer<typeof brandSchema>;

export function BrandFormModal({
  open,
  onOpenChange,
  brand,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brand: Brand | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isEdit = Boolean(brand);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BrandFormValues>({
    resolver: zodResolver(brandSchema),
    defaultValues: {
      brand_code: '',
      name: '',
      industry: '',
      description: '',
      is_active: 'active',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (brand) {
      reset({
        brand_code: brand.brand_code,
        name: brand.name,
        industry: brand.industry,
        description: brand.description || '',
        is_active: brand.is_active ? 'active' : 'inactive',
      });
    } else {
      reset({
        brand_code: '',
        name: '',
        industry: '',
        description: '',
        is_active: 'active',
      });
    }
  }, [open, brand, reset]);

  const onSubmit = async (values: BrandFormValues) => {
    try {
      const payload = {
        brand_code: values.brand_code,
        name: values.name,
        industry: values.industry,
        description: values.description || null,
        is_active: values.is_active === 'active',
      };
      if (brand) {
        await updateBrand(brand.id, payload);
        toast.success('Brand updated', `${values.name} saved.`);
      } else {
        await createBrand(payload);
        toast.success('Brand created', `${values.name} added.`);
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(
        isEdit ? 'Failed to update brand' : 'Failed to create brand',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Brand' : 'Add Brand'}</DialogTitle>
          <DialogDescription>
            Manage client D2C brand metadata. Configure processes and working rules
            from the brand details page.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogBody className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Brand Code"
                htmlFor="brand_code"
                required
                error={errors.brand_code?.message}
              >
                <Input
                  id="brand_code"
                  placeholder="e.g. BRD026"
                  {...register('brand_code')}
                />
              </FormField>
              <FormField
                label="Status"
                htmlFor="brand_status"
                error={errors.is_active?.message}
              >
                <Select id="brand_status" {...register('is_active')}>
                  <option value="active">Active</option>
                  <option value="inactive">Archived</option>
                </Select>
              </FormField>
            </div>
            <FormField
              label="Brand Name"
              htmlFor="brand_name"
              required
              error={errors.name?.message}
            >
              <Input
                id="brand_name"
                placeholder="e.g. UrbanWear"
                {...register('name')}
              />
            </FormField>
            <FormField
              label="Industry / Category"
              htmlFor="brand_industry"
              required
              error={errors.industry?.message}
            >
              <Input
                id="brand_industry"
                placeholder="e.g. Fashion & Apparel"
                {...register('industry')}
              />
            </FormField>
            <FormField
              label="Description"
              htmlFor="brand_desc"
              error={errors.description?.message}
            >
              <Textarea
                id="brand_desc"
                placeholder="Brief brand description..."
                {...register('description')}
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Save Changes' : 'Add Brand'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
