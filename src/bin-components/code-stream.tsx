import React, {
  forwardRef,
  useImperativeHandle,
  useRef,
  useEffect,
  useState,
  useMemo,
} from "react";
import { Brain } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CodeStreamHandle {
  pushCode: (text: string) => void;
  clear: () => void;
}

export type CodeStreamState = "idle" | "thinking" | "streaming" | "complete";

export interface CodeStreamProps {
  className?: string;
  height?: number | string;
  /** @deprecated Use `state` prop instead */
  isThinking?: boolean;
  /** Current state of the AI */
  state?: CodeStreamState;
}

/**
 * Simple syntax highlighting for JSON-like content.
 * Works with partial/incomplete JSON during streaming.
 */
function highlightCode(code: string): React.ReactNode[] {
  const result: React.ReactNode[] = [];
  let lastIndex = 0;

  const tokenRegex =
    /"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|-?\d+\.?\d*|true|false|null|[{}[\]:,]/g;

  let match;
  while ((match = tokenRegex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      result.push(
        <span key={`text-${lastIndex}`} className="text-zinc-400">
          {code.slice(lastIndex, match.index)}
        </span>
      );
    }

    const token = match[0];
    let colorClass = "text-zinc-300";

    if (token.startsWith('"') || token.startsWith("'")) {
      const afterMatch = code.slice(match.index + token.length).trimStart();
      if (afterMatch.startsWith(":")) {
        colorClass = "text-blue-400";
      } else {
        colorClass = "text-amber-300";
      }
    } else if (/^-?\d/.test(token)) {
      colorClass = "text-purple-400";
    } else if (token === "true" || token === "false") {
      colorClass = "text-green-400";
    } else if (token === "null") {
      colorClass = "text-red-400";
    } else if ("{[".includes(token)) {
      colorClass = "text-zinc-500";
    } else if ("}]".includes(token)) {
      colorClass = "text-zinc-500";
    } else if (token === ":" || token === ",") {
      colorClass = "text-zinc-600";
    }

    result.push(
      <span key={`token-${match.index}`} className={colorClass}>
        {token}
      </span>
    );

    lastIndex = match.index + token.length;
  }

  if (lastIndex < code.length) {
    result.push(
      <span key={`text-${lastIndex}`} className="text-zinc-400">
        {code.slice(lastIndex)}
      </span>
    );
  }

  return result;
}

/** Neural activity bars shown during thinking state */
function NeuralActivityBars() {
  const bars = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => ({
      id: i,
      height: 12 + Math.random() * 16,
      delay: i * 120,
    }));
  }, []);

  return (
    <div className="flex items-end justify-center gap-1 h-8">
      {bars.map((bar) => (
        <div
          key={bar.id}
          className="w-1 bg-violet-500/40 rounded-full"
          style={{
            height: bar.height,
            animation: `neuralPulse 0.8s ease-in-out infinite`,
            animationDelay: `${bar.delay}ms`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Code streaming display with neural activity visualization.
 * Shows streaming code/JSON with syntax highlighting.
 * Provides clear visual feedback for AI thinking/working states.
 */
export const CodeStream = forwardRef<CodeStreamHandle, CodeStreamProps>(
  ({ className, height = 200, state: stateProp }, ref) => {
    const [code, setCode] = useState("");
    const scrollRef = useRef<HTMLDivElement>(null);

    // Derive state from props (support legacy isThinking prop)
    const state: CodeStreamState = stateProp ?? (code ? "streaming" : "idle");

    const isThinkingState = state === "thinking";
    const isStreamingState = state === "streaming";
    const isCompleteState = state === "complete";
    const isIdleState = state === "idle";

    useImperativeHandle(ref, () => ({
      pushCode: (text: string) => {
        setCode((prev) => prev + text);
      },
      clear: () => {
        setCode("");
      },
    }));

    const highlightedCode = useMemo(() => highlightCode(code), [code]);

    useEffect(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, [code]);

    // Header text based on state
    const headerText = isThinkingState
      ? "Thinking..."
      : isStreamingState
      ? "Generating..."
      : isCompleteState
      ? "Complete"
      : "AI Reasoning";

    return (
      <div
        className={cn(
          "relative rounded-lg overflow-hidden flex flex-col transition-all duration-500",
          // State-based border and glow
          isThinkingState &&
            "border-violet-500/50 shadow-[0_0_30px_rgba(139,92,246,0.2)]",
          isStreamingState &&
            "border-emerald-500/30 shadow-[0_0_20px_rgba(16,185,129,0.1)]",
          isCompleteState && "border-emerald-500/50",
          isIdleState && "border-zinc-800",
          !isThinkingState &&
            !isStreamingState &&
            !isCompleteState &&
            !isIdleState &&
            "border-border",
          className
        )}
        style={{
          height,
          borderWidth: 1,
        }}
      >
        {/* Background with subtle gradient for thinking state */}
        <div
          className={cn(
            "absolute inset-0 transition-colors duration-500",
            isThinkingState
              ? "bg-gradient-to-b from-violet-950/20 to-zinc-950"
              : "bg-zinc-950"
          )}
        />

        {/* Animated shimmer overlay for thinking state */}
        {isThinkingState && (
          <div
            className="absolute inset-0 opacity-30 pointer-events-none"
            style={{
              background:
                "linear-gradient(90deg, transparent, rgba(139,92,246,0.1), transparent)",
              animation: "shimmer 2s infinite",
            }}
          />
        )}

        {/* Header bar with brain icon */}
        <div
          className={cn(
            "relative z-10 flex items-center h-8 px-3 border-b bg-zinc-900/80 transition-colors duration-300",
            isThinkingState ? "border-violet-500/30" : "border-zinc-800"
          )}
        >
          {/* Brain icon with ping effect */}
          <div className="relative mr-2">
            <Brain
              className={cn(
                "h-4 w-4 transition-colors duration-300",
                isThinkingState && "text-violet-400",
                isStreamingState && "text-emerald-400",
                isCompleteState && "text-emerald-500",
                isIdleState && "text-zinc-500"
              )}
            />
            {isThinkingState && (
              <span className="absolute inset-0 animate-ping rounded-full bg-violet-400/40" />
            )}
            {isStreamingState && (
              <span className="absolute inset-0 animate-pulse rounded-full bg-emerald-400/20" />
            )}
          </div>

          <span
            className={cn(
              "font-medium text-xs transition-colors duration-300",
              isThinkingState && "text-violet-300",
              isStreamingState && "text-emerald-300",
              isCompleteState && "text-emerald-400",
              isIdleState && "text-zinc-400"
            )}
          >
            {headerText}
          </span>

          {/* Subtle activity indicator dots */}
          {(isThinkingState || isStreamingState) && (
            <div className="ml-auto flex items-center gap-0.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn(
                    "w-1 h-1 rounded-full",
                    isThinkingState ? "bg-violet-400" : "bg-emerald-400"
                  )}
                  style={{
                    animation: "pulse 1s ease-in-out infinite",
                    animationDelay: `${i * 200}ms`,
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Code content area */}
        <div
          ref={scrollRef}
          className="relative flex-1 overflow-y-auto overflow-x-hidden p-3 font-mono text-[11px] leading-relaxed text-left scrollbar-thin scrollbar-track-transparent scrollbar-thumb-zinc-700 hover:scrollbar-thumb-zinc-600"
        >
          {/* Neural activity visualization when thinking and no code yet */}
          {isThinkingState && !code && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <NeuralActivityBars />
                <span className="text-[10px] text-violet-400/60 font-mono">
                  analyzing context...
                </span>
              </div>
            </div>
          )}

          {/* Code display */}
          <pre
            className={cn(
              "whitespace-pre-wrap break-all",
              isThinkingState && !code && "opacity-0"
            )}
          >
            {highlightedCode}
            {/* Enhanced cursor */}
            {(isThinkingState || isStreamingState) && (
              <span
                className={cn(
                  "inline-block w-0.5 h-3 ml-0.5 align-middle rounded-full",
                  isThinkingState ? "bg-violet-400" : "bg-emerald-400"
                )}
                style={{
                  animation: isStreamingState
                    ? "blink 0.5s step-end infinite"
                    : "pulse 1s ease-in-out infinite",
                }}
              />
            )}
          </pre>
        </div>

        {/* Activity indicator bar at bottom */}
        <div className="relative z-10 h-1 bg-zinc-900">
          {isThinkingState && (
            <div
              className="absolute inset-0 bg-gradient-to-r from-transparent via-violet-500 to-transparent"
              style={{
                animation: "shimmer 1.5s infinite",
              }}
            />
          )}
          {isStreamingState && (
            <div
              className="h-full bg-emerald-500/50 transition-all duration-300"
              style={{ width: "100%" }}
            />
          )}
          {isCompleteState && (
            <div className="h-full bg-emerald-500/70 w-full" />
          )}
        </div>

        {/* CSS Keyframes */}
        <style>{`
          @keyframes shimmer {
            0% { transform: translateX(-100%); }
            100% { transform: translateX(100%); }
          }
          @keyframes blink {
            0%, 100% { opacity: 1; }
            50% { opacity: 0; }
          }
          @keyframes neuralPulse {
            0%, 100% { 
              transform: scaleY(1); 
              opacity: 0.4;
            }
            50% { 
              transform: scaleY(1.5); 
              opacity: 0.8;
            }
          }
        `}</style>
      </div>
    );
  }
);

CodeStream.displayName = "CodeStream";
