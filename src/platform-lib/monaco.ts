import { loader } from "@monaco-editor/react";
import { version } from "monaco-editor/package.json";

loader.config({ paths: { vs: `/monaco/${version}/vs` } });
