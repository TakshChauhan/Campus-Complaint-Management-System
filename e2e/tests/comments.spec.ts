import { expect, test, type Page } from '@playwright/test';
import { SEED, storageFor } from './helpers';

// Needs S5-05 (comments API, #115) and S5-06 (comments UI, #123).

const STUDENT_MESSAGE = 'Is there an update on the projector?';
const STAFF_REPLY = 'A technician is booked for Tuesday morning.';

const thread = (page: Page) => page.getByRole('list', { name: 'Comments, oldest first' });

test.describe('Complaint comments', () => {
  test('student and handling staff exchange comments on a complaint', async ({ browser }) => {
    const studentContext = await browser.newContext({ storageState: storageFor('student') });
    const staffContext = await browser.newContext({ storageState: storageFor('itStaff') });
    const student = await studentContext.newPage();
    const staff = await staffContext.newPage();

    // 1. Student creates a fresh complaint for this run so the thread starts empty.
    const freshTitle = `E2E comments thread ${Date.now()}`;
    await student.goto('/complaints/new');
    await student.getByLabel('Complaint title').fill(freshTitle);
    await student
      .getByLabel('Description')
      .fill('Created during the E2E run to test a clean comment thread end to end.');
    await student.getByLabel('Department').selectOption({ label: 'IT Services' });

    const createComplaintPromise = student.waitForResponse(
      (res) => res.url().endsWith('/api/v1/complaints') && res.request().method() === 'POST',
    );
    await student.getByRole('button', { name: 'Submit complaint' }).click();
    const createComplaintRes = await createComplaintPromise;
    expect(createComplaintRes.status()).toBe(201);
    const createdComplaint = (await createComplaintRes.json()) as { id: number };
    const complaintId = createdComplaint.id;

    // 2. Student opens the new complaint: no comments yet, then posts one with extra spaces.
    await student.goto(`/complaints/${complaintId}`);
    await expect(student.getByText('No comments yet')).toBeVisible();

    const post = student.getByRole('button', { name: 'Post comment' });
    await student.getByLabel('Add a comment').fill(`   ${STUDENT_MESSAGE}   `);
    await post.click();
    const studentItem = thread(student).getByRole('listitem').nth(0);
    await expect(studentItem).toBeVisible();
    await expect(studentItem.locator('.comment__body')).toHaveText(STUDENT_MESSAGE);
    await expect(studentItem.getByText('You', { exact: true })).toBeVisible();

    // 3. Staff in the handling department open that exact complaint ID, see it, and reply.
    await staff.goto('/staff');
    await staff.getByRole('button', { name: new RegExp(`^#${complaintId}\\b`) }).click();
    const fromStudent = thread(staff).getByRole('listitem').nth(0);
    await expect(fromStudent).toBeVisible();
    await expect(fromStudent.locator('.comment__body')).toHaveText(STUDENT_MESSAGE);
    await expect(fromStudent.getByText('Student', { exact: true })).toBeVisible();
    await expect(fromStudent.getByText('E2E Student')).toBeVisible();

    await staff.getByLabel('Add a comment').fill(STAFF_REPLY);
    await staff.getByRole('button', { name: 'Post comment' }).click();
    await expect(thread(staff).getByRole('listitem')).toHaveCount(2);
    await expect(thread(staff).getByRole('listitem').nth(1).locator('.comment__body')).toHaveText(STAFF_REPLY);

    // 4. Student reloads and verifies the exact stored bodies from the real API and in the UI.
    const reloadCommentsPromise = student.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/complaints/${complaintId}/comments`) &&
        res.request().method() === 'GET',
    );
    await student.reload();
    const reloadCommentsRes = await reloadCommentsPromise;
    expect(reloadCommentsRes.status()).toBe(200);
    const apiComments = (await reloadCommentsRes.json()) as Array<{ body: string }>;
    expect(apiComments.map((c) => c.body)).toEqual([STUDENT_MESSAGE, STAFF_REPLY]);

    const items = thread(student).getByRole('listitem');
    await expect(items).toHaveCount(2);
    expect(await items.nth(0).locator('.comment__body').textContent()).toBe(STUDENT_MESSAGE);
    expect(await items.nth(1).locator('.comment__body').textContent()).toBe(STAFF_REPLY);
    await expect(items.nth(1).getByText('Staff', { exact: true })).toBeVisible();
    await expect(items.nth(1).getByText('E2E IT Staff')).toBeVisible();

    // End both pages on the thread so the run's screenshots show it.
    await thread(student).scrollIntoViewIfNeeded();
    await thread(staff).scrollIntoViewIfNeeded();

    await studentContext.close();
    await staffContext.close();
  });

  test('a blank comment cannot be posted', async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageFor('student') });
    const page = await context.newPage();
    await page.goto('/complaints');
    await page.getByText(SEED.resolvedTitle, { exact: true }).click();

    await page.getByLabel('Add a comment').fill('     ');
    await expect(page.getByRole('button', { name: 'Post comment' })).toBeDisabled();
    await context.close();
  });
});
