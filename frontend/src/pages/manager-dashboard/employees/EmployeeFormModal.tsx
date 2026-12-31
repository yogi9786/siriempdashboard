import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/shared/ui/Modal';
import { Button } from '../../../components/shared/ui/Button';
import { Input } from '../../../components/shared/ui/Input';
import { Select } from '../../../components/shared/ui/Select';
import { useToast } from '../../../context/ToastContext';
import { Compass, User, Briefcase, Phone, Sparkles, Eye, EyeOff } from 'lucide-react';
import { DesignationSelect } from '../../../components/shared/DesignationSelect';
import api from '../../../api/client';

export interface EmployeeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  employeeToEdit?: any | null;
}

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  employeeToEdit,
}) => {
  const { success, error: toastError } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState({
    employee_code: '',
    full_name: '',
    phone: '',
    email: '',
    date_of_joining: new Date().toISOString().split('T')[0],
    designation: 'Sales Executive',
    department: 'Sales Department',
    status: 'active',
    is_outdoor_marketing_employee: false,
    profile_photo_url: '',
    notes: '',
    password: '',
  });

  useEffect(() => {
    if (employeeToEdit) {
      setFormData({
        employee_code: employeeToEdit.employee_code || '',
        full_name: employeeToEdit.full_name || '',
        phone: employeeToEdit.phone || '',
        email: employeeToEdit.email || '',
        date_of_joining: employeeToEdit.date_of_joining || new Date().toISOString().split('T')[0],
        designation: (employeeToEdit.designation || 'SALES EXECUTIVE').trim().toUpperCase(),
        department: employeeToEdit.department || (employeeToEdit.is_outdoor_marketing_employee ? 'Outdoor Marketing' : 'Sales Department'),
        status: employeeToEdit.status || 'active',
        is_outdoor_marketing_employee: employeeToEdit.is_outdoor_marketing_employee || false,
        profile_photo_url: employeeToEdit.profile_photo_url || '',
        notes: employeeToEdit.notes || '',
        password: '',
      });
    } else {
      setFormData({
        employee_code: '',
        full_name: '',
        phone: '',
        email: '',
        date_of_joining: new Date().toISOString().split('T')[0],
        designation: 'SALES EXECUTIVE',
        department: 'Sales Department',
        status: 'active',
        is_outdoor_marketing_employee: false,
        profile_photo_url: '',
        notes: '',
        password: '',
      });
    }
  }, [employeeToEdit, isOpen]);

  const handleDepartmentChange = (dept: string) => {
    const isOutdoor = dept === 'Outdoor Marketing';
    setFormData((prev) => ({
      ...prev,
      department: dept,
      is_outdoor_marketing_employee: isOutdoor,
      designation: isOutdoor && prev.designation === 'Sales Executive' ? 'Field Marketing Executive' : prev.designation,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.full_name.trim()) {
      toastError('Please enter the employee full name.');
      return;
    }
    if (!employeeToEdit && !formData.employee_code.trim()) {
      toastError('Please enter the employee ID code.');
      return;
    }

    setIsLoading(true);
    try {
      const isOutdoor = formData.department === 'Outdoor Marketing' || formData.is_outdoor_marketing_employee;

      const payload = {
        ...formData,
        full_name: formData.full_name.trim(),
        employee_code: formData.employee_code.trim() || undefined,
        phone: formData.phone.trim() || '',
        email: formData.email.trim() || null,
        designation: formData.designation.trim() || (isOutdoor ? 'Field Marketing Executive' : 'Sales Executive'),
        department: formData.department.trim() || 'Sales Department',
        is_outdoor_marketing_employee: isOutdoor,
        profile_photo_url: formData.profile_photo_url.trim() || null,
        notes: formData.notes.trim() || null,
        password: !employeeToEdit && formData.password.trim() ? formData.password.trim() : undefined,
      };

      if (employeeToEdit) {
        await api.put(`/api/v1/employees/${employeeToEdit.id}`, payload);
        success(`Staff member ${payload.full_name} updated successfully.`);
      } else {
        await api.post('/api/v1/employees', payload);
        success('Staff member registered successfully.');
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Failed to save employee profile.';
      toastError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={employeeToEdit ? 'Edit Showroom Employee' : 'Register Showroom Employee'}
      subtitle={employeeToEdit ? `Updating profile for ${employeeToEdit.full_name}` : 'Add staff to showroom workforce roster'}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={handleSubmit} isLoading={isLoading}>
            {employeeToEdit ? 'Save Changes' : 'Register Employee'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Section 1: Basic Information */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9A782F] pb-1 border-b border-[#EFECE3]">
            <User className="w-3.5 h-3.5 text-[#C6A45C]" />
            <span>Personal Information</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full Name *"
              placeholder="Enter full name"
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              required
              autoFocus
            />
            <Input
              label="Employee ID Code *"
              placeholder="e.g. SIRI-235"
              value={formData.employee_code}
              onChange={(e) => setFormData({ ...formData, employee_code: e.target.value.toUpperCase() })}
              required={!employeeToEdit}
              disabled={!!employeeToEdit}
              helperText={employeeToEdit ? 'Employee ID code is locked' : 'Required (e.g. SIRI-235)'}
            />
          </div>
        </div>

        {/* Section 2: Role & Department */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9A782F] pb-1 border-b border-[#EFECE3]">
            <Briefcase className="w-3.5 h-3.5 text-[#C6A45C]" />
            <span>Role & Showroom Assignment</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Department *"
              value={formData.department}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              options={[
                { value: 'Sales Department', label: 'Sales Department (Floor Staff)' },
                { value: 'Marketing', label: 'Marketing' },
                { value: 'Outdoor Marketing', label: 'Outdoor Marketing (Field Rep)' },
              ]}
            />
            <DesignationSelect
              label="Designation"
              value={formData.designation}
              onChange={(val) => setFormData({ ...formData, designation: val })}
              selectClassName="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E6E2D8] text-sm font-medium text-[#1C1C1A] focus:outline-none focus:border-[#536B8A]"
              labelClassName="text-xs font-semibold text-[#5E5A52]"
            />
          </div>

          {formData.department === 'Outdoor Marketing' && (
            <div className="p-3 rounded-xl bg-[#F4EEDC] border border-[#DFCFA6] flex items-center gap-2.5 text-xs text-[#9A782F] font-semibold">
              <Compass className="w-4 h-4 text-[#C6A45C] shrink-0" />
              <span>Marked as Field Marketer • Target areas, customer leads, and campaigns can be assigned.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Joining Date"
              type="date"
              value={formData.date_of_joining}
              onChange={(e) => setFormData({ ...formData, date_of_joining: e.target.value })}
            />
            <Select
              label="Roster Status *"
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              options={[
                { value: 'active', label: 'Active on Duty' },
                { value: 'inactive', label: 'Inactive / On Leave' },
              ]}
            />
          </div>
        </div>

        {/* Section 3: Contact & Remarks */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9A782F] pb-1 border-b border-[#EFECE3]">
            <Phone className="w-3.5 h-3.5 text-[#C6A45C]" />
            <span>Contact Details & Notes</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Phone Number"
              placeholder="Enter mobile number"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            />
            <Input
              label="Email Address"
              type="email"
              placeholder="Enter email address"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />
          </div>

          {!employeeToEdit && (
            <div className="relative">
              <Input
                label="Login Password (Optional — min 6 chars)"
                type={showPassword ? 'text' : 'password'}
                placeholder="Set initial login password for this employee"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 bottom-2.5 text-[#8A857A] hover:text-[#1D1D1B] cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          )}

          <Input
            label="Internal Notes (Optional)"
            placeholder="Enter department / section"
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          />
        </div>
      </form>
    </Modal>
  );
};
