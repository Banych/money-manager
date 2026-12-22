import BackButton from '@/components/back-button';
import PageHeading from '@/components/ui/page-heading';

/**
 * A form page's top: the back arrow and the redesign's condensed title, no
 * subtitle (UI finishing pass, "The add form joins the redesign").
 */
export default function FormPageHeader({ title }: { title: string }) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <BackButton className="-ml-2 shrink-0" />
      <PageHeading>{title}</PageHeading>
    </div>
  );
}
