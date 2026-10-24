import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as comments from '../comments.service.js'
import * as discussions from '../../discussions/index.js'

function data<T>(result: { data: T | null; error: unknown }): T {
  expect(result.error).toBeNull()
  if (result.data === null) throw new Error('Expected data.')
  return result.data
}

function richParagraph(text: string, mentions: string[] = []) {
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: [
      {
        id: 'blk_c1',
        type: 'paragraph',
        data: {
          content: [
            { type: 'text', text },
            ...mentions.map((userId) => ({
              type: 'mention',
              userId,
              label: userId,
            })),
          ],
        },
      },
    ],
  }
}

describe.runIf(process.env.PROJECTS_PLANS_DB_TESTS === '1')(
  'rich comment persistence',
  () => {
    let organizationId: string
    let tenantId: string
    let projectId: string
    let issueIdentifier: string
    let discussionId: string
    const stamp = 1787767200n

    beforeEach(async () => {
      const suffix = randomUUID()
      organizationId = `comments-org-${suffix}`
      tenantId = generateId('tenant')
      projectId = generateId('project')
      issueIdentifier = `C${suffix.slice(0, 6).toUpperCase()}`
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'COM',
          slug: suffix,
          name: 'Comments',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: generateId('issue'),
          tenantId,
          projectId,
          number: 1,
          identifier: issueIdentifier,
          title: 'Commented work',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const discussion = data(
        await discussions.createDiscussion(organizationId, projectId, {
          title: 'Rich thread',
          body: 'Opening post',
          authorUserId: 'usr_author',
        })
      )
      discussionId = discussion.id
    })

    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })

    it('stores rich comments with a generated body and notifies node mentions', async () => {
      const created = data(
        await comments.create(organizationId, issueIdentifier, {
          contentFormat: 'richdoc',
          content: richParagraph('Hello ', ['usr_2']),
          authorUserId: 'usr_author',
        })
      )
      expect(created.contentFormat).toBe('richdoc')
      expect(created.contentSchemaVersion).toBe(1)
      expect(created.body).toContain('@[usr_2](user:usr_2)')

      const retrieved = data(
        await comments.retrieve(organizationId, issueIdentifier, created.id)
      )
      expect(retrieved.contentFormat).toBe('richdoc')
      expect(JSON.stringify(retrieved.content)).toContain('usr_2')

      const row = await prisma.comment.findUniqueOrThrow({
        where: { id: created.id },
      })
      expect(row.contentFormat).toBe('richdoc')
      expect(row.contentJson).not.toBeNull()

      const notifications = await prisma.notification.findMany({
        where: { tenantId, userId: 'usr_2', kind: 'mention' },
      })
      expect(notifications).toHaveLength(1)
    })

    it('keeps historical Markdown byte-identical until an explicit edit', async () => {
      const created = data(
        await comments.create(organizationId, issueIdentifier, {
          body: 'Legacy **bytes**  ',
          authorUserId: 'usr_author',
        })
      )
      expect(created.contentFormat).toBe('markdown')
      expect(created.content).toBeNull()

      const retrieved = data(
        await comments.retrieve(organizationId, issueIdentifier, created.id)
      )
      expect(retrieved.body).toBe('Legacy **bytes**  ')
      expect(retrieved.contentFormat).toBe('markdown')
    })

    it('converts Markdown to rich and back without residue', async () => {
      const created = data(
        await comments.create(organizationId, issueIdentifier, {
          body: 'Start plain',
          authorUserId: 'usr_author',
        })
      )
      const toRich = data(
        await comments.update(organizationId, issueIdentifier, created.id, {
          contentFormat: 'richdoc',
          content: richParagraph('Now rich'),
        })
      )
      expect(toRich.contentFormat).toBe('richdoc')
      expect(toRich.body).toContain('Now rich')

      const toMarkdown = data(
        await comments.update(organizationId, issueIdentifier, created.id, {
          body: 'Back to plain',
        })
      )
      expect(toMarkdown.contentFormat).toBe('markdown')
      expect(toMarkdown.content).toBeNull()
      const row = await prisma.comment.findUniqueOrThrow({
        where: { id: created.id },
      })
      expect(row.contentJson).toBeNull()
      expect(row.contentSchemaVersion).toBeNull()
    })

    it('rejects Plan-only blocks and notifies only added mentions on edit', async () => {
      const rejected = await comments.create(organizationId, issueIdentifier, {
        contentFormat: 'richdoc',
        content: {
          schema: '876.richdoc',
          version: 1,
          blocks: [
            {
              id: 'blk_t1',
              type: 'timeline',
              data: {
                entries: [{ label: [{ type: 'text', text: 'M1' }] }],
              },
            },
          ],
        },
        authorUserId: 'usr_author',
      })
      expect(rejected.error?.code).toBe('projects/invalid-request')

      const created = data(
        await comments.create(organizationId, issueIdentifier, {
          body: 'Hello @[Bee](user:usr_2)',
          authorUserId: 'usr_author',
        })
      )
      data(
        await comments.update(organizationId, issueIdentifier, created.id, {
          body: 'Hello @[Bee](user:usr_2) @[Cee](user:usr_3)',
        })
      )
      data(
        await comments.update(organizationId, issueIdentifier, created.id, {
          body: 'Hello @[Bee](user:usr_2) @[Cee](user:usr_3) again',
        })
      )
      const forBee = await prisma.notification.count({
        where: { tenantId, userId: 'usr_2', kind: 'mention' },
      })
      const forCee = await prisma.notification.count({
        where: { tenantId, userId: 'usr_3', kind: 'mention' },
      })
      expect(forBee).toBe(1)
      expect(forCee).toBe(1)
    })

    it('snapshots rich post formats across the edit window', async () => {
      const created = data(
        await discussions.createPost(organizationId, projectId, discussionId, {
          contentFormat: 'richdoc',
          content: richParagraph('Before'),
          authorUserId: 'usr_author',
        })
      )
      expect(created.contentFormat).toBe('richdoc')

      const updated = data(
        await discussions.updatePost(
          organizationId,
          projectId,
          discussionId,
          created.id,
          {
            contentFormat: 'richdoc',
            content: richParagraph('After'),
            authorUserId: 'usr_author',
          },
          Math.floor(Date.now() / 1000) + 5000
        )
      )
      expect(updated.editCount).toBe(1)
      const edits = await prisma.discussionPostEdit.findMany({
        where: { postId: created.id },
      })
      expect(edits).toHaveLength(1)
      expect(edits[0]?.contentFormat).toBe('richdoc')
      expect(JSON.stringify(edits[0]?.contentJson)).toContain('Before')
    })
  }
)
