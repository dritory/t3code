import { useGT } from "gt-react";
import { LocateFixedIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

/** Ends the code column's top bar: while on, the code opens each file the running turn edits. */
export function FollowAgentToggle(props: {
  readonly following: boolean;
  readonly onToggle: () => void;
}) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          className="shrink-0 [-webkit-app-region:no-drag]"
          variant="ghost"
          size="icon-sm"
          aria-label={gt`Follow the agent`}
          aria-pressed={props.following}
          onClick={props.onToggle}
        />
      }
      label={gt`Follow the agent: open each file as it edits it.`}
      side="bottom"
    >
      <LocateFixedIcon className={props.following ? "text-primary" : undefined} />
    </SharedTooltipTrigger>
  );
}
