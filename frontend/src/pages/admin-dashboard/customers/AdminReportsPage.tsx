import React from 'react';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { CustomerReportsView } from '../../../components/shared/customers/CustomerReportsView';

export const AdminReportsPage: React.FC = () => {
  const { selectedBranchId } = useAdminBranch();
  return <CustomerReportsView mode="admin" branchId={selectedBranchId} />;
};
