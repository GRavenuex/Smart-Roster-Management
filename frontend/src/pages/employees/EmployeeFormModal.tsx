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
import { WEEKDAYS } from '@/utils/constants';
import { todayIsoDate } from '@/utils/format';
import { createEmployee, updateEmployee } from '@/services/employeeService';
import { useToast } from '@/context/ToastContext';
import type { Employee, Pod } from '@/types';

const employeeFormSchema = z.object({
  employee_code: z.string().trim().min(2, 'Employee ID is required.').max(30),
  full_name: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Enter a valid email address.'),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^[+]?[0-9\s\-()]{7,20}$/.test(v),
      'Enter a valid phone number.'
    ),
  designation: z.string().trim().min(2, 'Designation is required.').max(100),
  pod_id: z.string().uuid('Select an assigned pod.'),
  joining_date: z.string().min(1, 'Joining date is required.'),
  preferred_weekly_off: z.string(),
  weekly_offs_per_week: z.coerce.number().int().min(0).max(3),
  is_active: z.enum(['active', 'inactive']),
  notes: z.string().max(1000),
});

type EmployeeFormValues = z.infer<typeof employeeFormSchema>;

export function EmployeeFormModal({
  open,
  onOpenChange,
  employee,
  pods,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Employee | null;
  pods: Pod[];
  onSaved: () => void;
}) {
  const toast = useToast();
  const isEdit = Boolean(employee);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: {
      employee_code: '',
      full_name: '',
      email: '',
      phone: '',
      designation: 'Operations Associate',
      pod_id: '',
      joining_date: todayIsoDate(),
      preferred_weekly_off: '7',
      weekly_offs_per_week: 1,
      is_active: 'active',
      notes: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (employee) {
      reset({
        employee_code: employee.employee_code,
        full_name: employee.full_name,
        email: employee.email,
        phone: employee.phone || '',
        designation: employee.designation,
        pod_id: employee.pod_id,
        joining_date: employee.joining_date,
        preferred_weekly_off: employee.preferred_weekly_off
          ? String(employee.preferred_weekly_off)
          : '',
        weekly_offs_per_week: employee.weekly_offs_per_week,
        is_active: employee.is_active ? 'active' : 'inactive',
        notes: employee.notes || '',
      });
    } else {
      reset({
        employee_code: '',
        full_name: '',
        email: '',
        phone: '',
        designation: 'Operations Associate',
        pod_id: pods.find((p) => p.is_active)?.id || '',
        joining_date: todayIsoDate(),
        preferred_weekly_off: '7',
        weekly_offs_per_week: 1,
        is_active: 'active',
        notes: '',
      });
    }
  }, [open, employee, pods, reset]);

  const onSubmit = async (values: EmployeeFormValues) => {
    try {
      const payload = {
        employee_code: values.employee_code,
        full_name: values.full_name,
        email: values.email,
        phone: values.phone || null,
        designation: values.designation,
        pod_id: values.pod_id,
        joining_date: values.joining_date,
        preferred_weekly_off: values.preferred_weekly_off
          ? Number(values.preferred_weekly_off)
          : null,
        weekly_offs_per_week: values.weekly_offs_per_week,
        is_active: values.is_active === 'active',
        notes: values.notes || null,
      };

      if (employee) {
        await updateEmployee(employee.id, payload);
        toast.success('Employee updated', `${values.full_name} has been saved.`);
      } else {
        await createEmployee(payload);
        toast.success('Employee added', `${values.full_name} has been created.`);
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(
        isEdit ? 'Failed to update employee' : 'Failed to add employee',
        err instanceof Error ? err.message : 'Please check the form fields.'
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Employee' : 'Add Employee'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Update employment details, assigned pod, and weekly-off preference.'
              : 'Add a new team member or pod lead to the workforce directory.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Employee ID"
              htmlFor="employee_code"
              required
              error={errors.employee_code?.message}
            >
              <Input
                id="employee_code"
                placeholder="e.g. EMP033"
                {...register('employee_code')}
              />
            </FormField>

            <FormField
              label="Full Name"
              htmlFor="full_name"
              required
              error={errors.full_name?.message}
            >
              <Input
                id="full_name"
                placeholder="e.g. Priya Nair"
                {...register('full_name')}
              />
            </FormField>

            <FormField
              label="Email"
              htmlFor="emp_email"
              required
              error={errors.email?.message}
            >
              <Input
                id="emp_email"
                type="email"
                placeholder="name@company.com"
                {...register('email')}
              />
            </FormField>

            <FormField
              label="Phone Number"
              htmlFor="emp_phone"
              error={errors.phone?.message}
            >
              <Input
                id="emp_phone"
                placeholder="+91-9800000000"
                {...register('phone')}
              />
            </FormField>

            <FormField
              label="Designation"
              htmlFor="designation"
              required
              error={errors.designation?.message}
            >
              <Input
                id="designation"
                placeholder="e.g. Operations Associate"
                {...register('designation')}
              />
            </FormField>

            <FormField
              label="Assigned Pod"
              htmlFor="pod_id"
              required
              error={errors.pod_id?.message}
            >
              <Select id="pod_id" {...register('pod_id')}>
                <option value="">Select a pod</option>
                {pods
                  .filter((p) => p.is_active || p.id === employee?.pod_id)
                  .map((pod) => (
                    <option key={pod.id} value={pod.id}>
                      {pod.name} ({pod.pod_code})
                    </option>
                  ))}
              </Select>
            </FormField>

            <FormField
              label="Joining Date"
              htmlFor="joining_date"
              required
              error={errors.joining_date?.message}
            >
              <Input id="joining_date" type="date" {...register('joining_date')} />
            </FormField>

            <FormField
              label="Preferred Weekly-Off Day"
              htmlFor="preferred_weekly_off"
              hint="Soft preference (configure mandatory offs on employee details)"
              error={errors.preferred_weekly_off?.message}
            >
              <Select id="preferred_weekly_off" {...register('preferred_weekly_off')}>
                <option value="">No preference</option>
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={String(d.value)}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Weekly Offs Per Week"
              htmlFor="weekly_offs_per_week"
              error={errors.weekly_offs_per_week?.message}
            >
              <Input
                id="weekly_offs_per_week"
                type="number"
                min={0}
                max={3}
                {...register('weekly_offs_per_week')}
              />
            </FormField>

            <FormField
              label="Employment Status"
              htmlFor="emp_status"
              error={errors.is_active?.message}
            >
              <Select id="emp_status" {...register('is_active')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive / Archived</option>
              </Select>
            </FormField>

            <FormField
              label="Notes"
              htmlFor="emp_notes"
              className="sm:col-span-2"
              error={errors.notes?.message}
            >
              <Textarea
                id="emp_notes"
                placeholder="Optional internal notes..."
                {...register('notes')}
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
              {isEdit ? 'Save Changes' : 'Add Employee'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
