---
name: companion-repo
description: Builds a small, Claude-usable GitHub repository that ships with an article, guide or white paper: defensive scripts or detection content, synthetic samples, offline tests, CI, CLAUDE.md and a Claude skill. Use when a piece should come with code, rules, checklists or a lab readers can run.
---

# Companion repo

A companion repo is information gain an engine and a reader can verify: the article explains, the repo proves.

## Build
Run the `repo-builder` subagent (or follow `agents/repo-builder.md`) with the brief and final article. Write files to `final/repo/<repo-name>/`.

Required: README (quick start, map of artifacts to article sections, link back to the article), MIT LICENSE, SECURITY.md (authorized use), CLAUDE.md, `.claude/skills/<slug>/SKILL.md`, the artifacts (Sigma, KQL or SPL rules; PowerShell or Python audit scripts; checklists as YAML or CSV; lab setup), synthetic `examples/`, offline `tests/`, and `.github/workflows/validate.yml`.

## Verify before shipping
1. Run the tests locally; they must pass offline.
2. Every README command runs as written.
3. Scan for secrets and personal data: `grep -rEn "(sk-ant-|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|ghp_)" final/repo` must return nothing.
4. Defensive scope only. If the topic is an attack technique, ship the detection, hardening and lab-validation side.

## Publish
Create the repo under the organization's GitHub account (a human with org rights does this), push, set the description and topics from `final/distribution.md`, then replace `{{ORG}}` in `final/jsonld.json` and `{{ARTICLE_URL}}` in the README if the URL was not known at build time. The SoftwareSourceCode schema links the article and the repo both ways.
