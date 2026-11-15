import React from 'react';
import { ExecutiveManagerView, ExecutiveManagerViewProps } from './ExecutiveManagerView';

export interface ManagerViewProps extends ExecutiveManagerViewProps {}

/**
 * ManagerView - Pusat Kendali Otorisasi & Approval Eksekutif Manager
 * Menyediakan antrean approval PO Pabrik, audit mikro laba rugi, dan otorisasi anggaran
 */
export const ManagerView: React.FC<ManagerViewProps> = (props) => {
  return <ExecutiveManagerView {...props} />;
};

export default ManagerView;
export { ExecutiveManagerView };
