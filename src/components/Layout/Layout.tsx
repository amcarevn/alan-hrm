import { ReactNode, useState } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';
import NotificationDrawer from './NotificationDrawer';
import ImportantAlertsGate from '../ImportantAlertsModal';
import { NotificationDrawerProvider, useNotificationDrawer } from '@/contexts/NotificationDrawerContext';

function LayoutInner({ children }: { children: ReactNode }) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const { drawerOpen, drawerInitialItem, unreadIds, markRead, closeDrawer } = useNotificationDrawer();

  return (
    <div className="h-full flex flex-col bg-primary-100">
      <Sidebar onCollapseChange={setIsSidebarCollapsed} />

      <div className={`flex flex-col flex-1 min-h-0 transition-all duration-300 ${isSidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64'}`}>
        <Header />

        {/* Điện thoại: chừa chỗ cho thanh điều hướng dưới đáy (h-16 + vùng an toàn) */}
        <main className="flex flex-col flex-1 min-h-0 overflow-y-auto pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-6">
          <div className="flex flex-col flex-1 min-h-0 w-full px-4 sm:px-6">{children}</div>
        </main>
      </div>

      <NotificationDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        initialItem={drawerInitialItem}
        unreadIds={unreadIds}
        onMarkRead={markRead}
      />

      {/* Cảnh báo hợp đồng / BHXH — tự hiện 1 lần mỗi phiên cho Admin/HR */}
      <ImportantAlertsGate />
    </div>
  );
}

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  return (
    <NotificationDrawerProvider>
      <LayoutInner>{children}</LayoutInner>
    </NotificationDrawerProvider>
  );
}
