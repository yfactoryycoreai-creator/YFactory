import StudentsWorkspace from '@/components/students-workspace';

export type SectionHubProps = {
  locale: string;
  getIdToken?: () => Promise<string>;
  onOpenProviderCenter: (providerId?: string) => void;
  onOpenChat: () => void;
  onOpenConnectors?: () => void;
};

export function StudentsSectionHub({
  locale,
  getIdToken,
  onOpenProviderCenter,
}: SectionHubProps) {
  return (
    <StudentsWorkspace
      locale={locale}
      getIdToken={getIdToken}
      onOpenProviderCenter={onOpenProviderCenter}
    />
  );
}