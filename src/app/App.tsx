import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { AddItemPage, EditItemPage } from '../features/inventory/ItemFormPage';
import { ItemPage } from '../features/inventory/ItemPage';
import { PurchasePage } from '../features/inventory/PurchasePage';
import { InventoryPage } from '../features/inventory/InventoryPage';
import { DesignerPage } from '../features/designer/DesignerPage';
import { DesignsPage } from '../features/designer/DesignsPage';
import { SpendingPage } from '../features/costing/SpendingPage';
import { BackupPage } from '../features/backup/BackupPage';
import { applyUpdate, onUpdateWaiting } from './update';
import { ArMeasurePage } from '../features/scan/ArMeasurePage';
import { CutoutPage } from '../features/scan/CutoutPage';
import { MeasurePage } from '../features/scan/MeasurePage';

const tabs = [
  { to: '/inventory', label: 'Inventory' },
  { to: '/designs', label: 'Designs' },
  { to: '/spending', label: 'Spending' },
  { to: '/backup', label: 'Backup' },
];

export function App() {
  const [updateWaiting, setUpdateWaiting] = useState(false);
  useEffect(() => onUpdateWaiting(() => setUpdateWaiting(true)), []);

  return (
    <div className="shell">
      {updateWaiting && (
        <div className="update-banner" role="status">
          <span>A new version is ready.</span>
          <button type="button" className="button" onClick={applyUpdate}>
            Update now
          </button>
        </div>
      )}
      <main className="content">
        <Routes>
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/inventory/new" element={<AddItemPage />} />
          <Route path="/inventory/:itemId" element={<ItemPage />} />
          <Route path="/inventory/:itemId/edit" element={<EditItemPage />} />
          <Route path="/inventory/:itemId/cutout" element={<CutoutPage />} />
          <Route path="/inventory/:itemId/measure" element={<MeasurePage />} />
          <Route path="/inventory/:itemId/ar" element={<ArMeasurePage />} />
          <Route path="/inventory/:itemId/purchase" element={<PurchasePage />} />
          <Route path="/inventory/:itemId/purchase/:purchaseId" element={<PurchasePage />} />
          <Route path="/designs" element={<DesignsPage />} />
          <Route path="/designs/:designId" element={<DesignerPage />} />
          <Route path="/spending" element={<SpendingPage />} />
          <Route path="/backup" element={<BackupPage />} />
          <Route path="*" element={<Navigate to="/inventory" replace />} />
        </Routes>
      </main>
      <nav className="tabs" aria-label="Main">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} className="tab">
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
