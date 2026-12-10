import { useGT } from "gt-react";
import { FolderTree } from "lucide-react";

import { Toggle } from "~/components/ui/toggle";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

/**
 * Folds the code layout's files column away and back. It leads the column's header while that
 * shows and the panel's tab bar otherwise, so it stays in the window's leading corner.
 */
export function FilesColumnToggle(props: {
  readonly shown: boolean;
  readonly onToggle: () => void;
}) {
  const gt = useGT();
  const label = props.shown ? gt`Hide files` : gt`Show files`;
  return (
    <SharedTooltipTrigger
      render={
        <Toggle
          className="shrink-0 [-webkit-app-region:no-drag]"
          variant="ghost"
          size="sm"
          pressed={props.shown}
          onPressedChange={props.onToggle}
          aria-label={label}
        />
      }
      label={label}
      side="bottom"
    >
      <FolderTree />
    </SharedTooltipTrigger>
  );
}
