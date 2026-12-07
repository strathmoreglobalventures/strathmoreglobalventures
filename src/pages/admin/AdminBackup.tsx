import BackupCenter from '@/components/admin/BackupCenter';

const AdminBackup = () => (
  <div className="space-y-4">
    <div>
      <h1 className="text-xl font-semibold">Backup Centre</h1>
      <p className="text-sm text-muted-foreground">Create and download full data backups.</p>
    </div>
    <BackupCenter />
  </div>
);

export default AdminBackup;
