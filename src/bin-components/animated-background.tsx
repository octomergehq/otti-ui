import { useEffect, useRef, useState } from "react";

type NodeType = "spreadsheet" | "product" | "dashboard";

interface Node {
  x: number;
  y: number;
  width: number;
  height: number;
  rows?: number;
  cols?: number;
  type: NodeType;
  color: string;
  glowIntensity?: number;
  barHeights?: number[]; // For dashboard bar chart (current values)
  targetBarHeights?: number[]; // For dashboard bar chart (target values for animation)
  pieSegments?: number[]; // For dashboard pie chart (current values)
  targetPieSegments?: number[]; // For dashboard pie chart (target values for animation)
}

type EdgeSide = "top" | "bottom" | "left" | "right" | "auto";

interface Connection {
  node1Index: number;
  node2Index: number;
  progress: number;
  speed: number;
  delay: number;
  distance: number;
  node1Edge?: EdgeSide;
  node2Edge?: EdgeSide;
}

const THEME = {
  dark: {
    background: "#030712",
    nodeBackground: "rgba(3, 7, 18, 0.95)",
    connection: "167, 139, 250", // purple
    overlayGradient:
      "linear-gradient(to bottom, rgba(3, 7, 18, 1) 0%, rgba(3, 7, 18, 0.8) 30%, rgba(3, 7, 18, 0) 100%)",
    colors: ["rgba(139, 92, 246, 0.3)", "rgba(59, 130, 246, 0.3)"],
    gridLineOpacity: "0.15",
    textStroke: "rgba(255, 255, 255, 0.2)",
  },
  light: {
    background: "#ffffff",
    nodeBackground: "rgba(255, 255, 255, 0.95)",
    connection: "124, 58, 237", // darker purple
    overlayGradient:
      "linear-gradient(to bottom, rgba(255, 255, 255, 1) 0%, rgba(255, 255, 255, 0.8) 30%, rgba(255, 255, 255, 0) 100%)",
    colors: ["rgba(124, 58, 237, 0.3)", "rgba(37, 99, 235, 0.3)"],
    gridLineOpacity: "0.1",
    textStroke: "rgba(0, 0, 0, 0.1)",
  },
};

export function AnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<Node[]>([]);
  const connectionsRef = useRef<Connection[]>([]);
  const animationFrameRef = useRef<number | undefined>(undefined);
  const [isDark, setIsDark] = useState(true);

  // Detect theme changes
  useEffect(() => {
    const checkTheme = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };

    checkTheme();

    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => observer.disconnect();
  }, []);

  const currentTheme = isDark ? THEME.dark : THEME.light;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Initialize nodes (spreadsheet-like rectangles)
    const initNodes = () => {
      // Base dimensions (designed for 1800x1400)
      const baseWidth = 1800;
      const baseHeight = 1400;
      const scaleX = canvas.width / baseWidth;
      const scaleY = canvas.height / baseHeight;
      const scale = Math.min(scaleX, scaleY); // Use uniform scale to maintain proportions

      const sheetWidth = 300 * scale;
      const sheetHeight = 200 * scale;

      // Helper function to scale coordinates
      const sx = (x: number) => x * scaleX;
      const sy = (y: number) => y * scaleY;

      // Define a preset scene layout with scaled positions
      const nodes: Node[] = [
        // Top left - Spreadsheet
        {
          x: sx(300),
          y: sy(300),
          width: sheetWidth,
          height: sheetHeight,
          rows: 6,
          cols: 8,
          type: "spreadsheet",
          color: currentTheme.colors[0]!, // purple
        },
        // Top right - Spreadsheet
        {
          x: sx(1800 - 300),
          y: sy(250),
          width: sheetWidth,
          height: sheetHeight,
          rows: 5,
          cols: 7,
          type: "spreadsheet",
          color: currentTheme.colors[1]!, // blue
        },
        // Center left - Product (webshop)
        {
          x: sx(200),
          y: sy(1400 / 2 + 200),
          width: sheetWidth,
          height: sheetHeight,
          type: "product",
          color: currentTheme.colors[0]!, // purple
        },
        // Center right - Spreadsheet
        {
          x: sx(1800 - 200),
          y: sy(1400 / 2),
          width: sheetWidth,
          height: sheetHeight,
          rows: 6,
          cols: 8,
          type: "spreadsheet",
          color: currentTheme.colors[0]!, // purple
        },
        // Bottom left - Spreadsheet
        {
          x: sx(400),
          y: sy(1400 - 120),
          width: sheetWidth,
          height: sheetHeight,
          rows: 5,
          cols: 6,
          type: "spreadsheet",
          color: currentTheme.colors[0]!, // purple
        },
        // Bottom right - Dashboard
        {
          x: sx(1400),
          y: sy(1400 - 200),
          width: sheetWidth,
          height: sheetHeight,
          type: "dashboard",
          color: currentTheme.colors[1]!, // blue
        },
      ];

      nodesRef.current = nodes;

      // Define explicit connections between nodes with optional edge specifications
      // Indices: 0=top-left, 1=top-right, 2=center-left, 3=center-right, 4=bottom-left, 5=bottom-right
      const connectionPairs: Array<[number, number, EdgeSide?, EdgeSide?]> = [
        [0, 1, "auto", "auto"], // top-left to top-right
        [0, 2, "auto", "auto"], // top-left to center-left
        [1, 3, "auto", "auto"], // top-right to center-right
        [2, 3, "auto", "auto"], // center-left to center-right
        [2, 4, "bottom", "auto"], // center-left to bottom-left
        [3, 5, "bottom", "right"], // center-right (bottom edge) to bottom-right (top edge)
        [4, 5, "auto", "auto"], // bottom-left to bottom-right
      ];

      // Calculate speeds based on distance to achieve uniform pixels/second
      const pixelsPerFrame = 2; // constant visual speed (pixels per frame at 60fps)
      const connections: Connection[] = connectionPairs.map(
        ([i, j, node1Edge, node2Edge]) => {
          const node1 = nodes[i];
          const node2 = nodes[j];
          const dx = node2!.x - node1!.x;
          const dy = node2!.y - node1!.y;
          const distance = Math.sqrt(dx * dx + dy * dy);

          // Speed (progress per frame) is inversely proportional to distance
          // progress = pixels_traveled / total_distance
          // pixels_traveled_per_frame = pixelsPerFrame
          // so: progress_per_frame = pixelsPerFrame / distance
          const speed = pixelsPerFrame / distance;

          // Calculate delay: shorter distances get longer delays to balance out total cycle time
          // Longer distances naturally take more time, so they need less delay
          const minDelay = 60; // minimum delay frames (1 second)
          const maxDelay = 180; // maximum delay frames (3 seconds)
          const minDistance = 300;
          const maxDistance = 1500;
          const normalizedDistance = Math.max(
            0,
            Math.min(1, (distance - minDistance) / (maxDistance - minDistance)),
          );
          const delayFrames = Math.round(
            maxDelay - normalizedDistance * (maxDelay - minDelay),
          );

          return {
            node1Index: i,
            node2Index: j,
            progress: 0,
            speed: speed,
            delay: 0,
            distance: delayFrames,
            node1Edge: node1Edge || "auto",
            node2Edge: node2Edge || "auto",
          };
        },
      );

      connectionsRef.current = connections;
    };

    // Set canvas size and reinitialize nodes on resize
    const resizeCanvas = () => {
      // Use the parent container's size instead of window size
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = window.innerHeight;
      } else {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }
      // Reinitialize nodes with new canvas dimensions
      initNodes();
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    // Draw product skeleton (webshop layout)
    const drawProduct = (node: Node) => {
      ctx.save();
      ctx.translate(node.x, node.y);

      const glowIntensity = node.glowIntensity || 0;
      const borderRadius = 12;
      const x = -node.width / 2;
      const y = -node.height / 2;

      // Draw background fill
      ctx.fillStyle = currentTheme.nodeBackground;
      ctx.beginPath();
      ctx.moveTo(x + borderRadius, y);
      ctx.lineTo(x + node.width - borderRadius, y);
      ctx.quadraticCurveTo(x + node.width, y, x + node.width, y + borderRadius);
      ctx.lineTo(x + node.width, y + node.height - borderRadius);
      ctx.quadraticCurveTo(
        x + node.width,
        y + node.height,
        x + node.width - borderRadius,
        y + node.height,
      );
      ctx.lineTo(x + borderRadius, y + node.height);
      ctx.quadraticCurveTo(
        x,
        y + node.height,
        x,
        y + node.height - borderRadius,
      );
      ctx.lineTo(x, y + borderRadius);
      ctx.quadraticCurveTo(x, y, x + borderRadius, y);
      ctx.closePath();
      ctx.fill();

      if (glowIntensity > 0) {
        ctx.shadowBlur = 15 * glowIntensity;
        ctx.shadowColor = node.color.replace("0.3", "0.6");
        ctx.lineWidth = 2 + 1 * glowIntensity;
      } else {
        ctx.lineWidth = 2;
      }

      // Draw outer border with rounded corners
      ctx.strokeStyle = node.color;
      ctx.beginPath();
      ctx.moveTo(x + borderRadius, y);
      ctx.lineTo(x + node.width - borderRadius, y);
      ctx.quadraticCurveTo(x + node.width, y, x + node.width, y + borderRadius);
      ctx.lineTo(x + node.width, y + node.height - borderRadius);
      ctx.quadraticCurveTo(
        x + node.width,
        y + node.height,
        x + node.width - borderRadius,
        y + node.height,
      );
      ctx.lineTo(x + borderRadius, y + node.height);
      ctx.quadraticCurveTo(
        x,
        y + node.height,
        x,
        y + node.height - borderRadius,
      );
      ctx.lineTo(x, y + borderRadius);
      ctx.quadraticCurveTo(x, y, x + borderRadius, y);
      ctx.closePath();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = node.color.replace("0.3", "0.4");
      ctx.lineWidth = 1;

      // Draw sidebar (left side)
      const sidebarWidth = node.width * 0.2;
      ctx.beginPath();
      ctx.moveTo(x + sidebarWidth, y + 10);
      ctx.lineTo(x + sidebarWidth, y + node.height - 10);
      ctx.stroke();

      // Sidebar menu items (4 lines)
      for (let i = 0; i < 4; i++) {
        const itemY = y + 20 + i * 25;
        ctx.beginPath();
        ctx.moveTo(x + 10, itemY);
        ctx.lineTo(x + sidebarWidth - 10, itemY);
        ctx.stroke();
      }

      // Hero banner area
      const heroHeight = node.height * 0.25;
      const heroX = x + sidebarWidth + 15;
      const heroY = y + 15;
      const heroWidth = node.width - sidebarWidth - 30;
      const heroRadius = 8;

      // Draw hero with rounded corners
      ctx.beginPath();
      ctx.moveTo(heroX + heroRadius, heroY);
      ctx.lineTo(heroX + heroWidth - heroRadius, heroY);
      ctx.quadraticCurveTo(
        heroX + heroWidth,
        heroY,
        heroX + heroWidth,
        heroY + heroRadius,
      );
      ctx.lineTo(heroX + heroWidth, heroY + heroHeight - heroRadius);
      ctx.quadraticCurveTo(
        heroX + heroWidth,
        heroY + heroHeight,
        heroX + heroWidth - heroRadius,
        heroY + heroHeight,
      );
      ctx.lineTo(heroX + heroRadius, heroY + heroHeight);
      ctx.quadraticCurveTo(
        heroX,
        heroY + heroHeight,
        heroX,
        heroY + heroHeight - heroRadius,
      );
      ctx.lineTo(heroX, heroY + heroRadius);
      ctx.quadraticCurveTo(heroX, heroY, heroX + heroRadius, heroY);
      ctx.closePath();
      ctx.stroke();

      // Hero text lines
      const heroTextY = heroY + heroHeight * 0.4;
      ctx.beginPath();
      ctx.moveTo(heroX + 20, heroTextY);
      ctx.lineTo(heroX + heroWidth * 0.6, heroTextY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(heroX + 20, heroTextY + 10);
      ctx.lineTo(heroX + heroWidth * 0.4, heroTextY + 10);
      ctx.stroke();

      // Draw webshop grid: 3x2 product cards below hero
      const gridStartY = heroY + heroHeight + 20;
      const padding = 15;
      const cardMargin = 12;
      const cols = 3;
      const rows = 2;
      const availableHeight = node.height - (gridStartY - y) - padding;
      const cardWidth = (heroWidth - cardMargin * (cols - 1)) / cols;
      const cardHeight = (availableHeight - cardMargin * (rows - 1)) / rows;
      const cardRadius = 6;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const cardX = heroX + col * (cardWidth + cardMargin);
          const cardY = gridStartY + row * (cardHeight + cardMargin);

          // Draw product card with rounded corners
          ctx.beginPath();
          ctx.moveTo(cardX + cardRadius, cardY);
          ctx.lineTo(cardX + cardWidth - cardRadius, cardY);
          ctx.quadraticCurveTo(
            cardX + cardWidth,
            cardY,
            cardX + cardWidth,
            cardY + cardRadius,
          );
          ctx.lineTo(cardX + cardWidth, cardY + cardHeight - cardRadius);
          ctx.quadraticCurveTo(
            cardX + cardWidth,
            cardY + cardHeight,
            cardX + cardWidth - cardRadius,
            cardY + cardHeight,
          );
          ctx.lineTo(cardX + cardRadius, cardY + cardHeight);
          ctx.quadraticCurveTo(
            cardX,
            cardY + cardHeight,
            cardX,
            cardY + cardHeight - cardRadius,
          );
          ctx.lineTo(cardX, cardY + cardRadius);
          ctx.quadraticCurveTo(cardX, cardY, cardX + cardRadius, cardY);
          ctx.closePath();
          ctx.stroke();

          // Product image area (top 55% of card)
          const imgHeight = cardHeight * 0.55;
          const imgPadding = 8;

          // Image box with rounded top corners
          ctx.beginPath();
          ctx.moveTo(cardX + imgPadding + cardRadius / 2, cardY + imgPadding);
          ctx.lineTo(
            cardX + cardWidth - imgPadding - cardRadius / 2,
            cardY + imgPadding,
          );
          ctx.quadraticCurveTo(
            cardX + cardWidth - imgPadding,
            cardY + imgPadding,
            cardX + cardWidth - imgPadding,
            cardY + imgPadding + cardRadius / 2,
          );
          ctx.lineTo(
            cardX + cardWidth - imgPadding,
            cardY + imgHeight - imgPadding,
          );
          ctx.lineTo(cardX + imgPadding, cardY + imgHeight - imgPadding);
          ctx.lineTo(cardX + imgPadding, cardY + imgPadding + cardRadius / 2);
          ctx.quadraticCurveTo(
            cardX + imgPadding,
            cardY + imgPadding,
            cardX + imgPadding + cardRadius / 2,
            cardY + imgPadding,
          );
          ctx.closePath();
          ctx.stroke();

          // Product title lines (2 short lines)
          const textY = cardY + imgHeight + 8;
          const textWidth = cardWidth - imgPadding * 2;
          ctx.beginPath();
          ctx.moveTo(cardX + imgPadding, textY);
          ctx.lineTo(cardX + imgPadding + textWidth * 0.8, textY);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(cardX + imgPadding, textY + 6);
          ctx.lineTo(cardX + imgPadding + textWidth * 0.5, textY + 6);
          ctx.stroke();

          // Price line
          ctx.beginPath();
          ctx.moveTo(cardX + imgPadding, cardY + cardHeight - imgPadding - 6);
          ctx.lineTo(
            cardX + imgPadding + textWidth * 0.3,
            cardY + cardHeight - imgPadding - 6,
          );
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    // Draw dashboard skeleton
    const drawDashboard = (node: Node) => {
      ctx.save();
      ctx.translate(node.x, node.y);

      const glowIntensity = node.glowIntensity || 0;
      const borderRadius = 12;
      const x = -node.width / 2;
      const y = -node.height / 2;

      // Draw background fill
      ctx.fillStyle = currentTheme.nodeBackground;
      ctx.beginPath();
      ctx.moveTo(x + borderRadius, y);
      ctx.lineTo(x + node.width - borderRadius, y);
      ctx.quadraticCurveTo(x + node.width, y, x + node.width, y + borderRadius);
      ctx.lineTo(x + node.width, y + node.height - borderRadius);
      ctx.quadraticCurveTo(
        x + node.width,
        y + node.height,
        x + node.width - borderRadius,
        y + node.height,
      );
      ctx.lineTo(x + borderRadius, y + node.height);
      ctx.quadraticCurveTo(
        x,
        y + node.height,
        x,
        y + node.height - borderRadius,
      );
      ctx.lineTo(x, y + borderRadius);
      ctx.quadraticCurveTo(x, y, x + borderRadius, y);
      ctx.closePath();
      ctx.fill();

      if (glowIntensity > 0) {
        ctx.shadowBlur = 15 * glowIntensity;
        ctx.shadowColor = node.color.replace("0.3", "0.6");
        ctx.lineWidth = 2 + 1 * glowIntensity;
      } else {
        ctx.lineWidth = 2;
      }

      // Draw outer border with rounded corners
      ctx.strokeStyle = node.color;
      ctx.beginPath();
      ctx.moveTo(x + borderRadius, y);
      ctx.lineTo(x + node.width - borderRadius, y);
      ctx.quadraticCurveTo(x + node.width, y, x + node.width, y + borderRadius);
      ctx.lineTo(x + node.width, y + node.height - borderRadius);
      ctx.quadraticCurveTo(
        x + node.width,
        y + node.height,
        x + node.width - borderRadius,
        y + node.height,
      );
      ctx.lineTo(x + borderRadius, y + node.height);
      ctx.quadraticCurveTo(
        x,
        y + node.height,
        x,
        y + node.height - borderRadius,
      );
      ctx.lineTo(x, y + borderRadius);
      ctx.quadraticCurveTo(x, y, x + borderRadius, y);
      ctx.closePath();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = node.color.replace("0.3", "0.4");
      ctx.lineWidth = 1;

      // Draw dashboard layout: KPI cards on top, bar chart and pie chart below
      const margin = 15;
      const kpiHeight = node.height * 0.2;
      const kpiWidth = (node.width - margin * 4) / 3;

      // Three KPI cards
      for (let i = 0; i < 3; i++) {
        const kpiX = x + margin + i * (kpiWidth + margin);
        ctx.strokeRect(kpiX, y + margin, kpiWidth, kpiHeight);

        if (i === 2) {
          // Third KPI: Mini line chart
          const chartPadding = 10;
          const chartW = kpiWidth - chartPadding * 2;
          const chartH = kpiHeight * 0.5;
          const chartStartY = y + margin + kpiHeight * 0.4;
          const points = 8;

          ctx.beginPath();
          for (let p = 0; p < points; p++) {
            const px = kpiX + chartPadding + (p / (points - 1)) * chartW;
            const py =
              chartStartY + Math.sin(p * 0.8) * chartH * 0.3 + chartH * 0.3;
            if (p === 0) {
              ctx.moveTo(px, py);
            } else {
              ctx.lineTo(px, py);
            }
          }
          ctx.stroke();
        } else {
          // First two KPIs: Number skeleton boxes
          const numY = y + margin + kpiHeight * 0.45;
          const numHeight = kpiHeight * 0.25;

          // Large number boxes (like "$100")
          const boxCount = i === 0 ? 3 : 4; // Different number of digits
          const boxWidth = (kpiWidth - 40) / boxCount;
          const boxSpacing = 5;

          for (let b = 0; b < boxCount; b++) {
            const boxX = kpiX + 15 + b * (boxWidth + boxSpacing);
            ctx.strokeRect(boxX, numY, boxWidth - boxSpacing, numHeight);
          }

          // Label line above (like "Revenue")
          ctx.beginPath();
          ctx.moveTo(kpiX + 15, y + margin + kpiHeight * 0.25);
          ctx.lineTo(kpiX + kpiWidth * 0.6, y + margin + kpiHeight * 0.25);
          ctx.stroke();
        }
      }

      // Charts area (side by side)
      const chartY = y + margin * 2 + kpiHeight;
      const chartHeight = node.height - margin * 3 - kpiHeight;
      const chartWidth = (node.width - margin * 3) / 2;

      // Bar chart (left)
      const barChartX = x + margin;
      ctx.strokeRect(barChartX, chartY, chartWidth, chartHeight);

      // Initialize bar heights if not set
      if (!node.barHeights || node.barHeights.length !== 5) {
        node.barHeights = [0.5, 0.7, 0.4, 0.8, 0.6];
        node.targetBarHeights = [...node.barHeights];
      }
      if (!node.targetBarHeights) {
        node.targetBarHeights = [...node.barHeights];
      }

      // Animate bars towards target heights
      for (let i = 0; i < 5; i++) {
        const current = node.barHeights?.[i] ?? 0.5;
        const target = node.targetBarHeights?.[i] ?? 0.5;
        const diff = target - current;
        if (Math.abs(diff) > 0.01) {
          if (node.barHeights) {
            node.barHeights[i] = current + diff * 0.1; // Smooth interpolation
          }
        } else {
          if (node.barHeights) {
            node.barHeights[i] = target;
          }
        }
      }

      // Draw 5 bars with animated heights
      const barCount = 5;
      const barPadding = 20; // Equal padding on left and right
      const availableWidth = chartWidth - barPadding * 2;
      const totalGaps = barCount - 1; // Gaps between bars
      const barWidth = availableWidth / (barCount + totalGaps * 0.5); // Divide space for bars and gaps
      const gapWidth = barWidth * 0.5; // Gap is half the bar width
      const barAreaHeight = chartHeight - 40; // More padding to ensure bars fit

      for (let i = 0; i < barCount; i++) {
        const barX = barChartX + barPadding + i * (barWidth + gapWidth);
        const heightValue = node.barHeights?.[i] ?? 0.5;
        const normalizedHeight = Math.min(1, Math.max(0, heightValue)); // Clamp between 0 and 1
        const barHeight = normalizedHeight * barAreaHeight;
        const barY = chartY + chartHeight - 20 - barHeight; // Ensure bottom padding

        ctx.fillStyle = node.color.replace("0.3", "0.3");
        ctx.fillRect(barX, barY, barWidth, barHeight);
        ctx.strokeRect(barX, barY, barWidth, barHeight);
      }

      // Pie chart (right)
      const pieChartX = x + margin * 2 + chartWidth;
      ctx.strokeRect(pieChartX, chartY, chartWidth, chartHeight);

      // Initialize pie segments if not set
      if (!node.pieSegments || node.pieSegments.length !== 4) {
        node.pieSegments = [0.3, 0.25, 0.25, 0.2];
        node.targetPieSegments = [...node.pieSegments];
      }
      if (!node.targetPieSegments) {
        node.targetPieSegments = [...node.pieSegments];
      }

      // Animate pie segments towards target values
      for (let i = 0; i < 4; i++) {
        const current = node.pieSegments?.[i] ?? 0.25;
        const target = node.targetPieSegments?.[i] ?? 0.25;
        const diff = target - current;
        if (Math.abs(diff) > 0.005) {
          if (node.pieSegments) {
            node.pieSegments[i] = current + diff * 0.1; // Smooth interpolation
          }
        } else {
          if (node.pieSegments) {
            node.pieSegments[i] = target;
          }
        }
      }

      // Normalize pie segments to ensure they sum to 1
      const sum = node.pieSegments.reduce((a, b) => a + b, 0);
      const normalizedSegments = node.pieSegments.map((s) => s / sum);

      // Draw pie chart
      const pieCenterX = pieChartX + chartWidth / 2;
      const pieCenterY = chartY + chartHeight / 2;
      const pieRadius = Math.max(0, Math.min(chartWidth, chartHeight) * 0.35);

      let currentAngle = -Math.PI / 2; // Start at top

      normalizedSegments.forEach((segment, idx) => {
        const endAngle = currentAngle + segment * Math.PI * 2;

        ctx.beginPath();
        ctx.moveTo(pieCenterX, pieCenterY);
        ctx.arc(pieCenterX, pieCenterY, pieRadius, currentAngle, endAngle);
        ctx.closePath();
        ctx.stroke();

        // Fill with subtle color
        if (idx % 2 === 0) {
          ctx.fillStyle = node.color.replace("0.3", "0.15");
          ctx.fill();
        }

        currentAngle = endAngle;
      });

      ctx.restore();
    };

    // Draw spreadsheet-like grid
    const drawSpreadsheet = (node: Node) => {
      ctx.save();
      ctx.translate(node.x, node.y);

      const glowIntensity = node.glowIntensity || 0;
      const borderRadius = 12;
      const x = -node.width / 2;
      const y = -node.height / 2;

      // Draw background fill
      ctx.fillStyle = currentTheme.nodeBackground;
      ctx.beginPath();
      ctx.moveTo(x + borderRadius, y);
      ctx.lineTo(x + node.width - borderRadius, y);
      ctx.quadraticCurveTo(x + node.width, y, x + node.width, y + borderRadius);
      ctx.lineTo(x + node.width, y + node.height - borderRadius);
      ctx.quadraticCurveTo(
        x + node.width,
        y + node.height,
        x + node.width - borderRadius,
        y + node.height,
      );
      ctx.lineTo(x + borderRadius, y + node.height);
      ctx.quadraticCurveTo(
        x,
        y + node.height,
        x,
        y + node.height - borderRadius,
      );
      ctx.lineTo(x, y + borderRadius);
      ctx.quadraticCurveTo(x, y, x + borderRadius, y);
      ctx.closePath();
      ctx.fill();

      // Draw glow effect if active
      if (glowIntensity > 0) {
        ctx.shadowBlur = 15 * glowIntensity;
        ctx.shadowColor = node.color.replace("0.3", "0.6");
        ctx.lineWidth = 2 + 1 * glowIntensity;
      } else {
        ctx.lineWidth = 2;
      }

      // Draw outer border with rounded corners
      ctx.strokeStyle = node.color;
      ctx.beginPath();
      ctx.moveTo(x + borderRadius, y);
      ctx.lineTo(x + node.width - borderRadius, y);
      ctx.quadraticCurveTo(x + node.width, y, x + node.width, y + borderRadius);
      ctx.lineTo(x + node.width, y + node.height - borderRadius);
      ctx.quadraticCurveTo(
        x + node.width,
        y + node.height,
        x + node.width - borderRadius,
        y + node.height,
      );
      ctx.lineTo(x + borderRadius, y + node.height);
      ctx.quadraticCurveTo(
        x,
        y + node.height,
        x,
        y + node.height - borderRadius,
      );
      ctx.lineTo(x, y + borderRadius);
      ctx.quadraticCurveTo(x, y, x + borderRadius, y);
      ctx.closePath();
      ctx.stroke();

      // Reset shadow for grid lines
      ctx.shadowBlur = 0;

      // Draw grid lines (only for spreadsheets)
      if (node.rows && node.cols) {
        const cellWidth = node.width / node.cols;
        const cellHeight = node.height / node.rows;

        ctx.strokeStyle = node.color.replace(
          "0.3",
          currentTheme.gridLineOpacity,
        );
        ctx.lineWidth = 1;

        // Vertical lines
        for (let i = 1; i < node.cols; i++) {
          ctx.beginPath();
          ctx.moveTo(-node.width / 2 + i * cellWidth, -node.height / 2);
          ctx.lineTo(-node.width / 2 + i * cellWidth, node.height / 2);
          ctx.stroke();
        }

        // Horizontal lines
        for (let i = 1; i < node.rows; i++) {
          ctx.beginPath();
          ctx.moveTo(-node.width / 2, -node.height / 2 + i * cellHeight);
          ctx.lineTo(node.width / 2, -node.height / 2 + i * cellHeight);
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    // Get edge point helper
    const getEdgePoint = (
      node: Node,
      targetX: number,
      targetY: number,
      forceEdge?: EdgeSide,
    ) => {
      const halfWidth = node.width / 2;
      const halfHeight = node.height / 2;

      let edge: EdgeSide = "auto";

      if (forceEdge && forceEdge !== "auto") {
        edge = forceEdge;
      } else {
        // Auto-detect based on angle to target
        const angleToTarget = Math.atan2(targetY - node.y, targetX - node.x);
        const absAngle = Math.abs(angleToTarget);
        const isRight =
          angleToTarget > -Math.PI / 4 && angleToTarget < Math.PI / 4;
        const isLeft = absAngle > (3 * Math.PI) / 4;
        const isBottom =
          angleToTarget > Math.PI / 4 && angleToTarget < (3 * Math.PI) / 4;

        if (isRight) edge = "right";
        else if (isLeft) edge = "left";
        else if (isBottom) edge = "bottom";
        else edge = "top";
      }

      switch (edge) {
        case "right":
          return { x: node.x + halfWidth, y: node.y };
        case "left":
          return { x: node.x - halfWidth, y: node.y };
        case "bottom":
          return { x: node.x, y: node.y + halfHeight };
        case "top":
          return { x: node.x, y: node.y - halfHeight };
        default:
          return { x: node.x, y: node.y };
      }
    };

    // Get point on bezier curve at t (0 to 1)
    const getBezierPoint = (
      start: { x: number; y: number },
      cp1: { x: number; y: number },
      cp2: { x: number; y: number },
      end: { x: number; y: number },
      t: number,
    ) => {
      const t2 = t * t;
      const t3 = t2 * t;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const mt3 = mt2 * mt;

      return {
        x:
          start.x * mt3 +
          3 * cp1.x * mt2 * t +
          3 * cp2.x * mt * t2 +
          end.x * t3,
        y:
          start.y * mt3 +
          3 * cp1.y * mt2 * t +
          3 * cp2.y * mt * t2 +
          end.y * t3,
      };
    };

    // Draw bezier curve between two nodes
    const drawConnection = (
      node1: Node,
      node2: Node,
      progress?: number,
      node1Edge?: EdgeSide,
      node2Edge?: EdgeSide,
    ) => {
      const dx = node2.x - node1.x;
      const dy = node2.y - node1.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      // Use fixed opacity for all connections, with slight fade for very long ones
      const opacity = Math.max(0.3, Math.min(0.5, (1 - distance / 1200) * 0.5));

      const start = getEdgePoint(node1, node2.x, node2.y, node1Edge);
      const end = getEdgePoint(node2, node1.x, node1.y, node2Edge);

      ctx.beginPath();
      ctx.moveTo(start.x, start.y);

      // Control points to create curves that exit/enter perpendicular to edges

      // Determine the exit direction from start node (perpendicular to its edge)
      const startAngle = Math.atan2(node2.y - node1.y, node2.x - node1.x);
      let startOutAngle = startAngle;

      // Adjust based on which edge we're exiting from
      const startDx = start.x - node1.x;
      const startDy = start.y - node1.y;
      if (Math.abs(startDx) > Math.abs(startDy)) {
        // Exiting from left or right edge
        startOutAngle = startDx > 0 ? 0 : Math.PI;
      } else {
        // Exiting from top or bottom edge
        startOutAngle = startDy > 0 ? Math.PI / 2 : -Math.PI / 2;
      }

      // Determine the entry direction to end node (perpendicular to its edge)
      const endAngle = Math.atan2(node1.y - node2.y, node1.x - node2.x);
      let endInAngle = endAngle;

      const endDx = end.x - node2.x;
      const endDy = end.y - node2.y;
      if (Math.abs(endDx) > Math.abs(endDy)) {
        // Entering from left or right edge
        endInAngle = endDx > 0 ? 0 : Math.PI;
      } else {
        // Entering from top or bottom edge
        endInAngle = endDy > 0 ? Math.PI / 2 : -Math.PI / 2;
      }

      // Place control points along the perpendicular exit/entry directions
      const controlDistance = distance * 0.3;
      const cp1x = start.x + Math.cos(startOutAngle) * controlDistance;
      const cp1y = start.y + Math.sin(startOutAngle) * controlDistance;
      const cp2x = end.x + Math.cos(endInAngle) * controlDistance;
      const cp2y = end.y + Math.sin(endInAngle) * controlDistance;

      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, end.x, end.y);

      // Use a brighter purple color
      ctx.strokeStyle = `rgba(${currentTheme.connection}, ${opacity})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Draw animated dot if progress is provided
      if (progress !== undefined) {
        const cp1 = { x: cp1x, y: cp1y };
        const cp2 = { x: cp2x, y: cp2y };
        const dotPos = getBezierPoint(start, cp1, cp2, end, progress);

        ctx.beginPath();
        ctx.arc(dotPos.x, dotPos.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${currentTheme.connection}, ${opacity + 0.3})`;
        ctx.fill();

        // Add glow effect
        ctx.beginPath();
        ctx.arc(dotPos.x, dotPos.y, 8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${currentTheme.connection}, ${(opacity + 0.3) * 0.3})`;
        ctx.fill();
      }
    };

    // Animation loop
    const animate = () => {
      // Fill with background color instead of clearing to ensure proper background
      ctx.fillStyle = currentTheme.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Decay glow intensity on all nodes
      nodesRef.current.forEach((node) => {
        if (node.glowIntensity && node.glowIntensity > 0) {
          node.glowIntensity = Math.max(0, node.glowIntensity - 0.008);
        }
      });

      // Update connection progress and trigger glow
      connectionsRef.current.forEach((conn) => {
        // If in delay phase, count down
        if (conn.delay > 0) {
          conn.delay--;
          return; // Skip animation while delaying
        }

        const prevProgress = conn.progress;
        conn.progress += conn.speed;

        // Check if dot reached the end (node2) - only glow on arrival
        if (prevProgress < 1 && conn.progress >= 1) {
          const node2 = nodesRef.current[conn.node2Index];
          if (node2) {
            // Smoothly increase glow instead of sudden jump
            node2.glowIntensity = Math.min(1, (node2.glowIntensity || 0) + 0.6);

            // Update dashboard visualizations when data arrives
            if (node2.type === "dashboard") {
              // Update bar chart
              node2.targetBarHeights = Array.from(
                { length: 5 },
                () => Math.random() * 0.6 + 0.2,
              );

              // Update pie chart - generate random segments that sum to 1
              const randomValues = Array.from(
                { length: 4 },
                () => Math.random() * 0.5 + 0.1,
              );
              const total = randomValues.reduce((a, b) => a + b, 0);
              node2.targetPieSegments = randomValues.map((v) => v / total);
            }
          }
          conn.progress = 0; // Reset to start
          conn.delay = conn.distance; // Set delay before next animation
        }
      });

      // Draw connections with animated dots
      connectionsRef.current.forEach((conn) => {
        const node1 = nodesRef.current[conn.node1Index];
        const node2 = nodesRef.current[conn.node2Index];
        if (node1 && node2) {
          // Only show dot if not in delay phase
          const showDot = conn.delay === 0;
          drawConnection(
            node1,
            node2,
            showDot ? conn.progress : undefined,
            conn.node1Edge,
            conn.node2Edge,
          );
        }
      });

      // Draw nodes based on their type
      nodesRef.current.forEach((node) => {
        switch (node.type) {
          case "spreadsheet":
            drawSpreadsheet(node);
            break;
          case "product":
            drawProduct(node);
            break;
          case "dashboard":
            drawDashboard(node);
            break;
        }
      });

      animationFrameRef.current = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [currentTheme]);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="absolute top-0 left-0 right-0 z-0"
        style={{ height: "100vh", width: "100%", maxWidth: "100%" }}
      />
      {/* Gradient overlay - opaque at top, transparent at bottom */}
      <div
        className="absolute top-0 left-0 right-0 z-[1] pointer-events-none"
        style={{
          height: "100vh",
          background: currentTheme.overlayGradient,
        }}
      />
    </>
  );
}
