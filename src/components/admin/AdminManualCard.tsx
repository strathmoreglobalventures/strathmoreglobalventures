import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BookOpen, Download } from 'lucide-react';

const AdminManualCard = () => (
  <Card className="glass border-border/50">
    <CardHeader className="pb-3">
      <CardTitle className="flex items-center gap-2 font-display text-base">
        <BookOpen className="h-5 w-5 text-primary" />
        Administrator System Manual
      </CardTitle>
      <CardDescription className="text-xs">
        A complete step-by-step guide to every operation on the admin dashboard — signing in, customers, pricing, billing,
        payments, receipts, refunds, notifications, reports, expenses, password changes and backups.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <Button asChild variant="outline" className="gap-2">
        <a href="/SGV-Admin-System-Manual.pdf" download="SGV-Admin-System-Manual.pdf" target="_blank" rel="noopener">
          <Download className="h-4 w-4" />
          Download the manual (PDF)
        </a>
      </Button>
      <p className="text-xs text-muted-foreground">
        Keep a printed copy in the office. For technical support contact silicontechsolutionslimited@gmail.com.
      </p>
    </CardContent>
  </Card>
);

export default AdminManualCard;
