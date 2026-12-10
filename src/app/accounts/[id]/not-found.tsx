import BackLink from '@/components/back-link';

export default function AccountNotFound() {
  return (
    <div className="min-h-screen bg-background px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink
          label="Accounts"
          href="/accounts"
        />
        <div className="rounded-2xl bg-card p-6 text-card-foreground">
          <h1 className="text-2xl font-extrabold [font-stretch:75%]">
            Account not found
          </h1>
          <p className="mt-2 text-muted-foreground">
            It may have been deleted, or it belongs to another household.
          </p>
        </div>
      </div>
    </div>
  );
}
