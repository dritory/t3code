import { useGT } from "gt-react";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

/**
 * Folds the code layout's files column away and back. It leads the column's header while that
 * shows and the code column's top bar otherwise, so it stays in the window's leading corner.
 */
export function FilesColumnToggle(props: {
  readonly shown: boolean;
  readonly onToggle: () => void;
}) {
  const gt = useGT();
  const label = props.shown ? gt`Hide files` : gt`Show files`;
  const Icon = props.shown ? PanelLeftCloseIcon : PanelLeftOpenIcon;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          className="shrink-0 [-webkit-app-region:no-drag]"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-expanded={props.shown}
          onClick={props.onToggle}
        />
      }
      label={label}
      side="bottom"
    >
      <Icon />
    </SharedTooltipTrigger>
  );
}
