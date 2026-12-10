import MuiBox from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ElementType, HTMLAttributes, ReactElement, Ref } from "react";

// MUI's own Box type can make TypeScript fail with TS2590 ("union type too complex").
// This is the same component at runtime, with a much simpler type. Always import Box from here.
type BoxProps = HTMLAttributes<HTMLElement> & {
  sx?: SxProps<Theme>;
  component?: ElementType;
  ref?: Ref<any>;
  [prop: string]: any;
};
export const Box = MuiBox as unknown as (props: BoxProps) => ReactElement;
