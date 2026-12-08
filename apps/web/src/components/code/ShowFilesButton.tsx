import { useGT } from "gt-react";
import { FolderTree } from "lucide-react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

/** Brings back the code layout's files column from the start of the panel's tab bar. */
export function ShowFilesButton(props: { readonly onShow: () => void }) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={gt`Show files`}
          onClick={props.onShow}
        />
      }
      label={gt`Show files`}
    >
      <FolderTree />
    </SharedTooltipTrigger>
  );
}
