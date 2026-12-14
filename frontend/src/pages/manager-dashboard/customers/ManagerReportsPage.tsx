import React from 'react';
import { CustomerReportsView } from '../../../components/shared/customers/CustomerReportsView';

export const ManagerReportsPage: React.FC = () => {
  return <CustomerReportsView mode="manager" />;
};
