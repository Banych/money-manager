'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { setProductTags } from '@/lib/shopping/client';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

/** Tags of a product, typed comma-separated (e.g. "marinated, premium"). */
export default function ProductTagsEditor({
  productId,
  tags,
}: {
  productId: string;
  tags: string[];
}) {
  const router = useRouter();
  const [text, setText] = useState(tags.join(', '));
  const [saving, setSaving] = useState(false);
  const changed = text !== tags.join(', ');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await setProductTags(productId, text.split(','));
      setText(saved.tags.join(', '));
      toast.success('Tags saved.');
      router.refresh();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      className="flex gap-2"
      aria-label="Tags"
    >
      <Input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Tags, e.g. marinated, premium"
        aria-label="Tags, separated by commas"
        className="h-11"
      />
      <Button
        type="submit"
        className="h-11 shrink-0"
        disabled={!changed || saving}
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        Save
      </Button>
    </form>
  );
}
