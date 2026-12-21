// "Add to watchlist" on the instrument page (UI_SPEC §5.5): pick a watchlist, add the
// instrument by its UUID.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, PhoneReason, Select } from "../../components";
import { addWatchlistItem } from "../../lib/ipc";
import { toAppError } from "../../lib/types";
import { useWatchlists, watchlistKey } from "./queries";

export function addedToText(name: string): string {
  return `Added to ${name}.`;
}

export function AddToWatchlist({ instrumentId }: { instrumentId: string }) {
  const queryClient = useQueryClient();
  const lists = useWatchlists();
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const options = (lists.data ?? []).map((w) => ({ value: w.id, label: w.name }));
  const selected = chosen ?? options[0]?.value;
  const selectedName = options.find((o) => o.value === selected)?.label ?? "";

  const add = useMutation({
    mutationFn: (watchlistId: string) => addWatchlistItem(watchlistId, instrumentId),
    onSuccess: (_, watchlistId) =>
      queryClient.invalidateQueries({ queryKey: watchlistKey(watchlistId) }),
  });

  if (options.length === 0) {
    const reason = lists.isPending ? "Loading watchlists…" : "Create a watchlist first";
    return (
      <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:[&>button]:flex-1">
        <Button disabled title={reason}>
          Add to watchlist
        </Button>
        <PhoneReason>{reason}</PhoneReason>
      </div>
    );
  }

  // On a phone the picker and the button share a full-width row (UI_SPEC §4.1).
  return (
    <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:[&>button]:flex-1 max-md:[&>select]:flex-1 max-md:[&>span]:basis-full">
      {options.length > 1 && (
        <Select
          aria-label="Watchlist"
          options={options}
          value={selected}
          onChange={(e) => {
            setChosen(e.target.value);
            add.reset();
          }}
          className="w-48 max-md:w-auto max-md:min-w-0"
        />
      )}
      <Button
        disabled={add.isPending || selected === undefined}
        onClick={() => selected && add.mutate(selected)}
      >
        Add to watchlist
      </Button>
      {add.isSuccess && (
        <span role="status" className="text-[13px] text-text-2">
          {addedToText(selectedName)}
        </span>
      )}
      {add.isError && (
        <span role="alert" className="text-[13px] text-loss-text">
          {toAppError(add.error).message}
        </span>
      )}
    </div>
  );
}
