import BackLink from '@/components/back-link';

export default function AccountNotFound() {
  return (
    <div className="bg-background min-h-screen px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink
          label="Accounts"
          href="/accounts"
        />
        <div className="bg-card text-card-foreground rounded-2xl p-6">
          <h1 className="text-2xl font-extrabold [font-stretch:75%]">
            Account not found
          </h1>
          <p className="text-muted-foreground mt-2">
            It may have been deleted, or it belongs to another household.
          </p>
        </div>
      </div>
    </div>
  );
}
