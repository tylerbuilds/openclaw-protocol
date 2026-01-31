import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { loadStore } from "@/app/api/projects/store";
import type { SubProject } from "@/lib/projects/types";

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await params;
  const body = (await request.json()) as { name?: string };
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Name is required." }, { status: 400 });
  }

  const store = loadStore();
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const slug = slugify(name);
  const folderPath = path.join(project.repoPath, "projects", slug);

  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  const subProject: SubProject = {
    id: crypto.randomUUID(),
    name,
    folderPath,
    position: { x: 800, y: 300 },
    connectedTileIds: [],
    createdAt: Date.now(),
  };

  return NextResponse.json(subProject);
}
