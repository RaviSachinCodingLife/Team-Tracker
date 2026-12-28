import { useState } from "react";
import { Button, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import DownloadIcon from "@mui/icons-material/DownloadRounded";
import TableIcon from "@mui/icons-material/TableChartRounded";
import PdfIcon from "@mui/icons-material/PictureAsPdfRounded";
import CsvIcon from "@mui/icons-material/DescriptionRounded";
import { downloadFile } from "../lib/api";
import { useData } from "../state/Data";

// "Export" button: Excel, PDF or CSV generated on the server (managers only).
export default function ExportMenu({ path, label = "Export", disabled = false }: { path: string; label?: string; disabled?: boolean }) {
  const { toast } = useData();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (format: "xlsx" | "pdf" | "csv") => {
    setAnchor(null);
    setBusy(true);
    try {
      await downloadFile(`${path}${path.includes("?") ? "&" : "?"}format=${format}`, `export.${format}`);
      toast(`${format === "xlsx" ? "Excel" : format.toUpperCase()} file downloaded`);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <>
      <Button variant="outlined" startIcon={<DownloadIcon />} disabled={disabled || busy} onClick={(e) => setAnchor(e.currentTarget)}>{busy ? "Preparing..." : label}</Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <MenuItem onClick={() => go("xlsx")}><ListItemIcon><TableIcon fontSize="small" /></ListItemIcon><ListItemText>Excel (.xlsx)</ListItemText></MenuItem>
        <MenuItem onClick={() => go("pdf")}><ListItemIcon><PdfIcon fontSize="small" /></ListItemIcon><ListItemText>PDF</ListItemText></MenuItem>
        <MenuItem onClick={() => go("csv")}><ListItemIcon><CsvIcon fontSize="small" /></ListItemIcon><ListItemText>CSV</ListItemText></MenuItem>
      </Menu>
    </>
  );
}
