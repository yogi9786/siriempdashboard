import React from 'react';
import { HelpRequestsPanel } from '../../components/shared/help/HelpRequestsPanel';

export const HrHelpRequestsPage: React.FC = () => {
  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
      <HelpRequestsPanel portal="HR" />
    </div>
  );
};
