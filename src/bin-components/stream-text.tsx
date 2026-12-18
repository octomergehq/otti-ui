import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from "react";
import { Streamdown } from "@/components/ui/streamdown";
import { cn } from "@/lib/utils";

export interface StreamTextHandle {
  pushText: (text: string, options?: { append?: boolean }) => void;
  clear: () => void;
}

export interface StreamTextProps {
  className?: string;
  height?: number | string;
  expandedHeight?: number | string;
  /** If true, renders messages as markdown */
  markdown?: boolean;
}

export const StreamText = forwardRef<StreamTextHandle, StreamTextProps>(
  ({ className, height = 300, expandedHeight, markdown = false }, ref) => {
    const [messages, setMessages] = useState<string[]>([]);
    const [isExpanded, setIsExpanded] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);
    const bottomRef = useRef<HTMLDivElement>(null);
    const shouldAutoScrollRef = useRef(true);
    const isSelectionActiveRef = useRef(false);

    useImperativeHandle(ref, () => ({
      pushText: (text: string, options) => {
        setMessages((prev) => {
          if (options?.append && prev.length > 0) {
            const newPrev = [...prev];
            newPrev[newPrev.length - 1] += text;
            return newPrev;
          }
          return [...prev, text];
        });
      },
      clear: () => {
        setMessages([]);
      },
    }));

    // Monitor selection changes to pause auto-scroll
    useEffect(() => {
      const handleSelectionChange = () => {
        if (!isExpanded || !scrollRef.current) return;
        
        const selection = document.getSelection();
        if (!selection) return;

        // Check if selection is inside our component and not collapsed (cursor only)
        // If the user has selected text, we assume they are reading/copying and stop scrolling
        const hasSelection = selection.rangeCount > 0 && 
                             !selection.isCollapsed && 
                             scrollRef.current.contains(selection.anchorNode);
        
        isSelectionActiveRef.current = hasSelection;
        
        // If selection started, stop auto-scrolling
        if (hasSelection) {
           shouldAutoScrollRef.current = false;
        }
      };

      document.addEventListener("selectionchange", handleSelectionChange);
      return () => document.removeEventListener("selectionchange", handleSelectionChange);
    }, [isExpanded]);

    const handleScroll = () => {
      if (!scrollRef.current || !isExpanded) return;
      const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
      
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
      
      // If we are at the bottom and NO selection is active, resume auto-scroll
      if (isAtBottom && !isSelectionActiveRef.current) {
        shouldAutoScrollRef.current = true;
      } else if (!isAtBottom) {
        // User scrolled away, stop auto-scroll (unless it was just the system)
        // This is tricky because the system scrolling triggers onScroll.
        // We rely on the fact that if we initiated the scroll, we expect to be at bottom.
        // But if user scrolls up, isAtBottom becomes false.
        shouldAutoScrollRef.current = false;
      }
    };

    useEffect(() => {
      if (!scrollRef.current) return;

      if (!isExpanded) {
        // When collapsed, always keep at bottom - use scrollTop to avoid affecting window scroll
        shouldAutoScrollRef.current = true;
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      } else {
         // When expanded, only auto-scroll if sticky mode is active AND no selection
         if (shouldAutoScrollRef.current && !isSelectionActiveRef.current) {
            scrollRef.current.scrollTo({
              top: scrollRef.current.scrollHeight,
              behavior: "smooth"
            });
         }
      }
    }, [messages, isExpanded]);

    const handleContainerClick = () => {
        const selection = window.getSelection();
        if (selection && selection.toString().length > 0) {
            return;
        }
        setIsExpanded(!isExpanded);
    };

    return (
      <div
        onClick={handleContainerClick}
        className={cn(
          "relative border rounded-md bg-background overflow-hidden transition-all duration-300 cursor-pointer hover:border-primary/50",
          className
        )}
        style={{ height: isExpanded ? expandedHeight || "auto" : height }}
      >
        {/* Top Fade - Only visible when NOT expanded */}
        {!isExpanded && (
          <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-background to-transparent z-10 pointer-events-none" />
        )}

        {/* Scrollable Content */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className={cn(
            "h-full px-4 pt-4 pb-0 space-y-2",
            isExpanded ? "overflow-y-auto" : "overflow-hidden pointer-events-none select-none"
          )}
        >
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className="text-sm text-foreground text-left animate-in slide-in-from-bottom-2 fade-in duration-300"
            >
              {markdown ? (
                <Streamdown mode="static">{msg}</Streamdown>
              ) : (
                msg
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Bottom Fade - Only visible when NOT expanded */}
        {!isExpanded && (
          <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-background to-transparent z-10 pointer-events-none" />
        )}
      </div>
    );
  }
);

StreamText.displayName = "StreamText";
