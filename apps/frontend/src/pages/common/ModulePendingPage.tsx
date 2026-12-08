import { Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface ModulePendingPageProps {
  title: string;
  phase: string;
  description: string;
}

export function ModulePendingPage({ title, phase, description }: ModulePendingPageProps) {
  return (
    <Card className="mx-auto max-w-xl mt-8">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            {title}
          </CardTitle>
          <Badge variant="secondary">{phase}</Badge>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">
        This module route is wired into the Radhix Marketing Hub navigation and RBAC system and is scheduled for full backend + database implementation in {phase}.
      </CardContent>
    </Card>
  );
}
