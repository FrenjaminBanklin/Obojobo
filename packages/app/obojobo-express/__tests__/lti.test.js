import lti from '../server/lti'

let mockLti13Provider
jest.mock('../server/lti1p3_provider', () => ({
	getProvider: () => mockLti13Provider
}))
jest.mock('../server/db')
jest.mock('uuid')
jest.mock('../server/logger')
jest.mock('../server/insert_event')

const moment = require('moment')
const db = oboRequire('server/db')
const logger = oboRequire('server/logger')
const insertEvent = oboRequire('server/insert_event')

const logId = 'DEADBEEF-0000-DEAD-BEEF-1234DEADBEEF'
const mockAssessmentScoreDBCalls = (score, isPreview = false) => {
	db.one
		.mockResolvedValueOnce({
			id: 'assessment-score-id',
			userId: 'user-id',
			draftId: 'draft-id',
			contentId: 'content-id',
			assessmentId: 'assessment-id',
			attemptId: 'attempt-id',
			score,
			isPreview
		})
		.mockResolvedValueOnce({ id: 'new-lti-assessment-score-id' })
	insertEvent.mockResolvedValue(true)
}

const makeLti13LaunchRecord = overrides => ({
	id: 'lti13-launch-id',
	data: {
		obojoboLti1p3: {
			launchContext: 'signed-launch-context',
			lineItemId: 'ags-line-item-id',
			scoreImportable: true
		},
		'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
			lineitem: 'ags-line-item-id'
		}
	},
	lti_key: 'canvas-client-id',
	created_at: moment().toISOString(),
	draft_content_id: 'content-id',
	...overrides
})

const mockLti13ScoreSubmission = ({
	score = 80,
	previousScore = null,
	launch = makeLti13LaunchRecord(),
	insertScoreError = null,
	isPreview = false
} = {}) => {
	db.one.mockResolvedValueOnce({
		id: 'assessment-score-id',
		userId: 'user-id',
		draftId: 'draft-id',
		contentId: 'content-id',
		assessmentId: 'assessment-id',
		attemptId: 'attempt-id',
		score,
		isPreview
	})
	if (insertScoreError) {
		db.one.mockRejectedValueOnce(insertScoreError)
	} else {
		db.one.mockResolvedValueOnce({ id: 'new-lti-assessment-score-id' })
	}
	db.oneOrNone
		.mockResolvedValueOnce(previousScore === null ? null : { score_sent: previousScore })
		.mockResolvedValueOnce(launch)
	insertEvent.mockResolvedValue(true)
}

describe('lti', () => {
	beforeEach(() => {
		jest.resetAllMocks()
		mockLti13Provider = null
	})

	test.each([
		[0, true],
		[0.1, true],
		[0.9, true],
		[1, true],
		[-1, false],
		[1.1, false],
		[null, false],
		[undefined, false], //eslint-disable-line no-undefined
		[true, false],
		[false, false],
		[NaN, false],
		['0', false],
		['1', false],
		['0.5', false],
		[Infinity, false],
		[-Infinity, false]
	])('isScoreValid(%s) returns %s', (score, expected) => {
		expect(lti.isScoreValid(score)).toBe(expected)
	})

	test('isLaunchExpired checks if a launch is expired after 5 hours', () => {
		const isLaunchExpired = lti.isLaunchExpired

		expect(isLaunchExpired(moment().toISOString())).toBe(false)
		expect(
			isLaunchExpired(
				moment()
					.subtract(1, 'minute')
					.toISOString()
			)
		).toBe(false)
		expect(
			isLaunchExpired(
				moment()
					.subtract(295, 'minute')
					.toISOString()
			)
		).toBe(false)
		expect(
			isLaunchExpired(
				moment()
					.subtract(301, 'minute')
					.toISOString()
			)
		).toBe(true)
	})

	const unsent = 'error_newer_assessment_score_unsent'
	const unk = 'error_state_unknown'
	const invalid = 'error_invalid'
	const okNull = 'ok_null_score_not_sent'
	const match = 'ok_gradebook_matches_assessment_score'
	const noOutcome = 'ok_no_outcome_service'
	const okPreview = 'ok_preview_mode'

	test.each([
		['unknownOutcome', 'nullScore', false, false, okNull],
		['unknownOutcome', 'invalidScore', false, false, unk],
		['unknownOutcome', 'sameScore', false, false, match],
		['unknownOutcome', 'differentScore', false, false, unk],
		['unknownOutcome', 'nullScore', true, false, invalid],
		['unknownOutcome', 'invalidScore', true, false, invalid],
		['unknownOutcome', 'sameScore', true, false, invalid],
		['unknownOutcome', 'differentScore', true, false, invalid],
		['noOutcome', 'nullScore', false, false, noOutcome],
		['noOutcome', 'invalidScore', false, false, noOutcome],
		['noOutcome', 'sameScore', false, false, noOutcome],
		['noOutcome', 'differentScore', false, false, noOutcome],
		['noOutcome', 'nullScore', true, false, invalid],
		['noOutcome', 'invalidScore', true, false, invalid],
		['noOutcome', 'sameScore', true, false, invalid],
		['noOutcome', 'differentScore', true, false, invalid],
		['hasOutcome', 'nullScore', false, false, okNull],
		['hasOutcome', 'invalidScore', false, false, unk],
		['hasOutcome', 'sameScore', false, false, match],
		['hasOutcome', 'differentScore', false, false, unsent],
		['hasOutcome', 'nullScore', true, false, invalid],
		['hasOutcome', 'invalidScore', true, false, invalid],
		['hasOutcome', 'sameScore', true, false, match],
		['hasOutcome', 'differentScore', true, false, match],
		['unknownOutcome', 'nullScore', false, true, okPreview],
		['unknownOutcome', 'invalidScore', false, true, okPreview],
		['unknownOutcome', 'sameScore', false, true, okPreview],
		['unknownOutcome', 'differentScore', false, true, okPreview],
		['unknownOutcome', 'nullScore', true, true, okPreview],
		['unknownOutcome', 'invalidScore', true, true, okPreview],
		['unknownOutcome', 'sameScore', true, true, okPreview],
		['unknownOutcome', 'differentScore', true, true, okPreview],
		['noOutcome', 'nullScore', false, true, okPreview],
		['noOutcome', 'invalidScore', false, true, okPreview],
		['noOutcome', 'sameScore', false, true, okPreview],
		['noOutcome', 'differentScore', false, true, okPreview],
		['noOutcome', 'nullScore', true, true, okPreview],
		['noOutcome', 'invalidScore', true, true, okPreview],
		['noOutcome', 'sameScore', true, true, okPreview],
		['noOutcome', 'differentScore', true, true, okPreview],
		['hasOutcome', 'nullScore', false, true, okPreview],
		['hasOutcome', 'invalidScore', false, true, okPreview],
		['hasOutcome', 'sameScore', false, true, okPreview],
		['hasOutcome', 'differentScore', false, true, okPreview],
		['hasOutcome', 'nullScore', true, true, okPreview],
		['hasOutcome', 'invalidScore', true, true, okPreview],
		['hasOutcome', 'sameScore', true, true, okPreview],
		['hasOutcome', 'differentScore', true, true, okPreview]
	])(
		'getGradebookStatus(%s, %s, %s, %s) returns %s',
		(outcomeType, scoreType, replaceResultWasSentSuccessfully, isPreview, expected) => {
			expect(
				lti.getGradebookStatus(outcomeType, scoreType, replaceResultWasSentSuccessfully, isPreview)
			).toBe(expected)
		}
	)

	test('getLatestHighestAssessmentScoreRecord returns an object with expected properties', () => {
		const getLatestHighestAssessmentScoreRecord = lti.getLatestHighestAssessmentScoreRecord

		const mockQueryResults = {
			id: 'id',
			user_id: 'user_id',
			draft_id: 'draft_id',
			draft_content_id: 'content_id',
			assessment_id: 'assessment_id',
			attempt_id: 'attempt_id',
			score: 'score',
			is_preview: 'preview',
			score_details: 'details'
		}

		db.one.mockResolvedValueOnce(mockQueryResults)

		return getLatestHighestAssessmentScoreRecord(
			'user_id',
			'draft_id',
			'assessment_id',
			false
		).then(result => {
			expect(result).toEqual(mockQueryResults)
		})
	})

	test('getLatestHighestAssessmentScoreRecord returns error if nothing returned', () => {
		expect.hasAssertions()
		const getLatestHighestAssessmentScoreRecord = lti.getLatestHighestAssessmentScoreRecord
		const noDataError = new db.errors.QueryResultError(db.errors.queryResultErrorCode.noData)

		// simulate pg-promies.one throwing no results error
		db.one.mockRejectedValueOnce(noDataError)

		return expect(
			getLatestHighestAssessmentScoreRecord('user_id', 'draft_id', 'assessment_id', false)
		).rejects.toThrow('No assessment score found')
	})

	test('getLatestHighestAssessmentScoreRecord returns error toomany rows returned', () => {
		expect.hasAssertions()
		const getLatestHighestAssessmentScoreRecord = lti.getLatestHighestAssessmentScoreRecord
		const multipleResultError = new db.errors.QueryResultError(
			db.errors.queryResultErrorCode.multiple
		)

		// simulate pg-promies.one throwing multiple results error
		db.one.mockRejectedValueOnce(multipleResultError)

		return expect(
			getLatestHighestAssessmentScoreRecord('user_id', 'draft_id', 'assessment_id', false)
		).rejects.toBe(multipleResultError) // cant use expect().throws, so match the expected mock error
	})

	test('getLatestHighestAssessmentScoreRecord returns error if an error occurs', () => {
		expect.hasAssertions()
		const getLatestHighestAssessmentScoreRecord = lti.getLatestHighestAssessmentScoreRecord
		const otherError = new Error('some other error')

		// simulate some other error
		db.one.mockRejectedValueOnce(otherError)

		return expect(
			getLatestHighestAssessmentScoreRecord('user_id', 'draft_id', 'assessment_id', false)
		).rejects.toBe(otherError)
	})

	test('getLatestSuccessfulLTIAssessmentScoreRecord returns a record with expected values', () => {
		db.oneOrNone.mockResolvedValueOnce({ properties: 'properties' })

		return lti.getLatestSuccessfulLTIAssessmentScoreRecord(123).then(result => {
			expect(result).toEqual({
				properties: 'properties'
			})
		})
	})

	test('getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId returns expected values', () => {
		db.manyOrNone.mockResolvedValueOnce([
			{
				assessmentId: 'assessmentid',
				assessmentScoreId: 'assessment-score-id',
				scoreSent: 'score-sent',
				sentDate: 'lti-sent-date',
				status: 'status',
				gradebookStatus: 'gradebook-status',
				statusDetails: 'status-details'
			}
		])

		return lti
			.getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId('user-id', 'draft-id')
			.then(result => {
				expect(result).toEqual({
					assessmentid: {
						assessmentId: 'assessmentid',
						assessmentScoreId: 'assessment-score-id',
						scoreSent: 'score-sent',
						sentDate: 'lti-sent-date',
						status: 'status',
						gradebookStatus: 'gradebook-status',
						statusDetails: 'status-details'
					}
				})
			})
	})

	test('getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId searches on assessment', () => {
		db.manyOrNone.mockResolvedValueOnce([
			{
				assessmentId: 'assessment-id',
				assessmentScoreId: 'assessment-score-id',
				scoreSent: 'score-sent',
				sentDate: 'lti-sent-date',
				status: 'status',
				gradebookStatus: 'gradebook-status',
				statusDetails: 'status-details'
			}
		])

		return lti
			.getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId(
				'user-id',
				'draft-id',
				'resource-link-id',
				'assessment-id',
				false
			)
			.then(result => {
				expect(result).toEqual({
					'assessment-id': {
						assessmentId: 'assessment-id',
						assessmentScoreId: 'assessment-score-id',
						scoreSent: 'score-sent',
						sentDate: 'lti-sent-date',
						status: 'status',
						gradebookStatus: 'gradebook-status',
						statusDetails: 'status-details'
					}
				})
			})
	})

	test('getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId returns empty object when nothing returned from database', () => {
		expect.hasAssertions()
		db.manyOrNone.mockResolvedValueOnce(null)

		return lti
			.getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId('user-id', 'draft-id')
			.then(result => {
				expect(result).toEqual({})
			})
	})

	test('getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId throws errors', async () => {
		expect.hasAssertions()
		db.manyOrNone.mockRejectedValueOnce('mock-reject-error')
		try {
			await lti.getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId('user-id', 'draft-id')
		} catch (e) {
			expect(logger.error).toHaveBeenCalledWith(
				'Error in getLTIStatesByAssessmentIdForUserAndDraftAndResourceLinkId'
			)
			expect(logger.error).toHaveBeenCalledWith('mock-reject-error')
			expect(e).toBe('mock-reject-error')
		}
	})

	test('insertReplaceResultEvent calls insertEvent', () => {
		insertEvent.mockResolvedValueOnce('inserted')

		lti.insertReplaceResultEvent('mockUserId', 'mockDraftId', {}, {}, 'mockLTIResult').then(() => {
			expect(insertEvent).toHaveBeenCalled()
		})
	})

	test('insertReplaceResultEvent catches error', () => {
		insertEvent.mockRejectedValueOnce(new Error('mock Error'))

		return lti
			.insertReplaceResultEvent('mockUserId', 'mockDraftId', {}, {}, 'mockLTIResult')
			.then(() => {
				expect(logger.error).toHaveBeenCalledWith(
					'There was an error inserting the lti event:',
					new Error('mock Error')
				)
			})
	})

	test('logAndGetStatusForError logs unexpected error', () => {
		// All other errors are tested through other methods

		const result = lti.logAndGetStatusForError(new Error('Mock Error'), {}, logId)
		expect(result).toEqual({
			status: 'error_unexpected',
			statusDetails: { message: 'Mock Error' }
		})
	})

	test.each([
		['null score', { score: null }, false, 'not_attempted_score_is_null', 'ok_null_score_not_sent'],
		[
			'preview',
			{ score: 80, isPreview: true },
			true,
			'not_attempted_preview_mode',
			'ok_preview_mode'
		],
		['invalid score', { score: 120 }, false, 'error_score_is_invalid', 'error_state_unknown']
	])(
		'does not submit an AGS score for %s',
		async (description, mockOptions, isPreview, status, gradebookStatus) => {
			mockLti13ScoreSubmission(mockOptions)
			mockLti13Provider = { getLaunchContext: jest.fn() }

			const result = await lti.sendHighestAssessmentScore(
				'user-id',
				{ draftId: 'draft-id', contentId: 'content-id' },
				'assessment-id',
				isPreview,
				'resource-link-id'
			)

			expect(result).toMatchObject({ status, gradebookStatus, scoreSent: null })
			expect(mockLti13Provider.getLaunchContext).not.toHaveBeenCalled()
		}
	)

	test('does not use LTI 1.1 Outcomes for a launch record without LTI 1.3 data', async () => {
		mockLti13ScoreSubmission({
			launch: makeLti13LaunchRecord({
				data: {
					lis_outcome_service_url: 'https://lms.example/outcomes',
					lis_result_sourcedid: 'legacy-result-id'
				}
			})
		})
		mockLti13Provider = { getLaunchContext: jest.fn() }

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result).toMatchObject({
			status: 'not_attempted_no_outcome_service_for_launch',
			gradebookStatus: 'ok_no_outcome_service',
			scoreSent: null
		})
		expect(mockLti13Provider.getLaunchContext).not.toHaveBeenCalled()
	})

	test('records missing assessment-score and launch errors without calling AGS', async () => {
		const noDataError = new db.errors.QueryResultError(db.errors.queryResultErrorCode.noData)
		db.one.mockRejectedValueOnce(noDataError).mockResolvedValueOnce({
			id: 'new-lti-assessment-score-id'
		})
		insertEvent.mockResolvedValue(true)
		const noAssessmentResult = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)
		expect(noAssessmentResult.status).toBe('error_no_assessment_score_found')

		jest.resetAllMocks()
		mockLti13Provider = { getLaunchContext: jest.fn() }
		mockLti13ScoreSubmission({ launch: null })
		const noLaunchResult = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)
		expect(noLaunchResult.status).toBe('error_no_launch_found')
		expect(mockLti13Provider.getLaunchContext).not.toHaveBeenCalled()
	})

	test('records expired LTI 1.3 launches without sending an AGS score', async () => {
		mockLti13ScoreSubmission({
			launch: makeLti13LaunchRecord({
				created_at: moment()
					.subtract(301, 'minutes')
					.toISOString()
			})
		})
		mockLti13Provider = { getLaunchContext: jest.fn() }

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('error_launch_expired')
		expect(mockLti13Provider.getLaunchContext).not.toHaveBeenCalled()
	})

	test('uses the previous successful LTI 1.3 score to detect a matching score', async () => {
		mockLti13ScoreSubmission({ previousScore: 0.8 })
		const submitScore = jest.fn().mockResolvedValue({})
		mockLti13Provider = {
			getLaunchContext: jest.fn().mockResolvedValue({
				grading: {
					isAvailable: () => true,
					getLineItemById: jest.fn().mockResolvedValue({ scoreMaximum: 100 }),
					submitScore
				}
			})
		}

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('success')
		expect(result.gradebookStatus).toBe('ok_gradebook_matches_assessment_score')
		expect(submitScore).toHaveBeenCalled()
	})

	test('returns a recorded score result if storing the LTI 1.3 status fails', async () => {
		mockLti13ScoreSubmission({ insertScoreError: new Error('status insert failed') })
		mockLti13Provider = {
			getLaunchContext: jest.fn().mockResolvedValue({
				grading: {
					isAvailable: () => true,
					getLineItemById: jest.fn().mockResolvedValue({ scoreMaximum: 100 }),
					submitScore: jest.fn().mockResolvedValue({})
				}
			})
		}

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('success')
		expect(result.dbStatus).toBe('error')
		expect(logger.error).toHaveBeenCalledWith(
			'LTI bad error attempting to update database! :(',
			expect.any(String),
			expect.any(String)
		)
	})

	test('logs a synchronous event insertion failure after an AGS submission', async () => {
		mockLti13ScoreSubmission()
		mockLti13Provider = {
			getLaunchContext: jest.fn().mockResolvedValue({
				grading: {
					isAvailable: () => true,
					getLineItemById: jest.fn().mockResolvedValue({ scoreMaximum: 100 }),
					submitScore: jest.fn().mockResolvedValue({})
				}
			})
		}
		const eventError = new Error('event insertion failed synchronously')
		insertEvent.mockImplementationOnce(() => {
			throw eventError
		})

		await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(logger.error).toHaveBeenCalledWith(
			'LTI error with insertReplaceResultEvent',
			eventError.message,
			expect.anything()
		)
	})

	test('submits an LTI 1.3 assignment score through the launch line item', async () => {
		const now = moment().toISOString()
		const assessmentScore = {
			id: 'assessment-score-id',
			userId: 'user-id',
			draftId: 'draft-id',
			contentId: 'content-id',
			assessmentId: 'assessment-id',
			attemptId: 'attempt-id',
			score: 80,
			isPreview: false
		}
		db.one
			.mockResolvedValueOnce(assessmentScore)
			.mockResolvedValueOnce({ id: 'ags-score-record-id' })
		db.oneOrNone.mockResolvedValueOnce(null).mockResolvedValueOnce({
			id: 'launch-id',
			data: {
				obojoboLti1p3: {
					launchContext: 'signed-launch-context',
					lineItemId: null,
					scoreImportable: true
				},
				'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
					lineitem: 'ags-line-item-id',
					lineitems: 'https://canvas.example/line_items'
				}
			},
			lti_key: 'canvas-client-id',
			created_at: now,
			draft_content_id: 'content-id'
		})
		insertEvent.mockResolvedValue(true)

		const lineItem = { id: 'ags-line-item-id', scoreMaximum: 100 }
		const submitScore = jest.fn().mockResolvedValue({})
		const context = {
			idToken: { services: { assignmentAndGrades: { lineItemId: lineItem.id } } },
			grading: {
				isAvailable: () => true,
				getLineItemById: jest.fn().mockResolvedValue(lineItem),
				submitScore
			}
		}
		mockLti13Provider = { getLaunchContext: jest.fn().mockResolvedValue(context) }

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id', getTitle: () => 'Draft' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(mockLti13Provider.getLaunchContext).toHaveBeenCalledWith('signed-launch-context')
		expect(submitScore).toHaveBeenCalledWith(lineItem.id, {
			scoreGiven: 80,
			scoreMaximum: 100,
			activityProgress: 'Completed',
			gradingProgress: 'FullyGraded'
		})
		expect(result).toMatchObject({
			launchId: 'launch-id',
			scoreSent: 0.8,
			status: 'success',
			gradebookStatus: 'ok_gradebook_matches_assessment_score',
			dbStatus: 'recorded'
		})
	})

	test('does not attempt AGS when a launch has a line-items endpoint but no line-item ID', async () => {
		const now = moment().toISOString()
		db.one
			.mockResolvedValueOnce({
				id: 'assessment-score-id',
				userId: 'user-id',
				draftId: 'draft-id',
				contentId: 'content-id',
				assessmentId: 'assessment-id',
				attemptId: 'attempt-id',
				score: 75,
				isPreview: false
			})
			.mockResolvedValueOnce({ id: 'ags-score-record-id' })
		db.oneOrNone.mockResolvedValueOnce(null).mockResolvedValueOnce({
			id: 'launch-without-line-item-id',
			data: {
				obojoboLti1p3: {
					launchContext: 'signed-module-context',
					lineItemId: null,
					scoreImportable: true
				},
				'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
					lineitems: 'https://canvas.example/line_items'
				}
			},
			lti_key: 'canvas-client-id',
			created_at: now,
			draft_content_id: 'content-id'
		})
		insertEvent.mockResolvedValue(true)
		const getLaunchContext = jest.fn()
		mockLti13Provider = { getLaunchContext }

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id', getTitle: () => 'Draft' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(getLaunchContext).not.toHaveBeenCalled()
		expect(result).toMatchObject({
			scoreSent: null,
			status: 'not_attempted_no_outcome_service_for_launch',
			gradebookStatus: 'ok_no_outcome_service',
			dbStatus: 'recorded'
		})
		expect(db.one).toHaveBeenLastCalledWith(
			expect.stringContaining('INSERT INTO lti_assessment_scores'),
			expect.objectContaining({
				scoreSent: null,
				scoreSentStatus: 'not_attempted_no_outcome_service_for_launch',
				gradebookStatus: 'ok_no_outcome_service'
			})
		)
	})

	test('does not send an AGS score for a module item launch even when score import is enabled', async () => {
		const now = moment().toISOString()
		db.one
			.mockResolvedValueOnce({
				id: 'assessment-score-id',
				userId: 'user-id',
				draftId: 'draft-id',
				contentId: 'content-id',
				assessmentId: 'assessment-id',
				attemptId: 'attempt-id',
				score: 80,
				isPreview: false
			})
			.mockResolvedValueOnce({ id: 'ags-score-record-id' })
		db.oneOrNone.mockResolvedValueOnce(null).mockResolvedValueOnce({
			id: 'module-launch-id',
			data: {
				obojoboLti1p3: {
					launchContext: 'signed-module-context',
					lineItemId: null,
					scoreImportable: true
				}
			},
			lti_key: 'canvas-client-id',
			created_at: now,
			draft_content_id: 'content-id'
		})
		insertEvent.mockResolvedValue(true)

		const getLaunchContext = jest.fn()
		mockLti13Provider = { getLaunchContext }

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id', getTitle: () => 'Draft' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(getLaunchContext).not.toHaveBeenCalled()
		expect(result.status).toBe('not_attempted_no_outcome_service_for_launch')
		expect(result.scoreSent).toBeNull()
		expect(result.gradebookStatus).toBe('ok_no_outcome_service')
		expect(db.one).toHaveBeenLastCalledWith(
			expect.stringContaining('INSERT INTO lti_assessment_scores'),
			expect.objectContaining({
				scoreSent: null,
				scoreSentStatus: 'not_attempted_no_outcome_service_for_launch',
				gradebookStatus: 'ok_no_outcome_service'
			})
		)
	})

	test('sendHighestAssessmentScore errors when LTI 1.3 provider is not initialized', async () => {
		const now = moment().toISOString()
		mockLti13Provider = null
		mockAssessmentScoreDBCalls(100)

		db.oneOrNone.mockReset()
		db.oneOrNone
			.mockResolvedValueOnce(null) // no prior successful send
			.mockResolvedValueOnce({
				id: 'lti13-launch-id',
				data: {
					obojoboLti1p3: {
						launchContext: 'signed-launch-context',
						lineItemId: 'ags-line-item-id',
						scoreImportable: true
					},
					'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
						lineitem: 'ags-line-item-id'
					}
				},
				lti_key: 'canvas-client-id',
				created_at: now,
				draft_content_id: 'content-id'
			})

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('error_replace_result_failed')
		expect(result.gradebookStatus).toBe('error_newer_assessment_score_unsent')
		expect(result.dbStatus).toBe('recorded')
		expect(logger.error).toHaveBeenCalledWith(
			'LTI AGS score submission failed',
			expect.objectContaining({ message: 'LTI 1.3 provider is not initialized' })
		)
	})

	test('resolveAgsLineItem errors when AGS is not available for a given LTI launch', async () => {
		const context = {
			idToken: { services: { assignmentAndGrades: { lineItemId: 'ags-line-item-id' } } },
			grading: {
				isAvailable: () => false,
				getLineItemById: jest.fn(),
				submitScore: jest.fn()
			}
		}
		mockLti13Provider = { getLaunchContext: jest.fn().mockResolvedValue(context) }

		const now = moment().toISOString()
		mockAssessmentScoreDBCalls(100)

		db.oneOrNone.mockReset()
		db.oneOrNone
			.mockResolvedValueOnce(null) // no prior successful send
			.mockResolvedValueOnce({
				id: 'lti13-launch-id',
				data: {
					obojoboLti1p3: {
						launchContext: 'signed-launch-context',
						lineItemId: 'ags-line-item-id',
						scoreImportable: true
					},
					'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
						lineitem: 'ags-line-item-id'
					}
				},
				lti_key: 'canvas-client-id',
				created_at: now,
				draft_content_id: 'content-id'
			})

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('error_replace_result_failed')
		expect(result.gradebookStatus).toBe('error_newer_assessment_score_unsent')
		expect(result.dbStatus).toBe('recorded')
		expect(logger.error).toHaveBeenCalledWith(
			'LTI AGS score submission failed',
			expect.objectContaining({ message: 'AGS is not available for this LTI launch' })
		)
	})

	test('resolveAgsLineItem errors when an AGS line item has a non-finite maximum score', async () => {
		const context = {
			idToken: { services: { assignmentAndGrades: { lineItemId: 'ags-line-item-id' } } },
			grading: {
				isAvailable: () => true,
				getLineItemById: jest.fn().mockResolvedValue({ scoreMaximum: Infinity }),
				submitScore: jest.fn()
			}
		}
		mockLti13Provider = { getLaunchContext: jest.fn().mockResolvedValue(context) }

		const now = moment().toISOString()
		mockAssessmentScoreDBCalls(100)

		db.oneOrNone.mockReset()
		db.oneOrNone
			.mockResolvedValueOnce(null) // no prior successful send
			.mockResolvedValueOnce({
				id: 'lti13-launch-id',
				data: {
					obojoboLti1p3: {
						launchContext: 'signed-launch-context',
						lineItemId: 'ags-line-item-id',
						scoreImportable: true
					},
					'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
						lineitem: 'ags-line-item-id'
					}
				},
				lti_key: 'canvas-client-id',
				created_at: now,
				draft_content_id: 'content-id'
			})

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('error_replace_result_failed')
		expect(result.gradebookStatus).toBe('error_newer_assessment_score_unsent')
		expect(result.dbStatus).toBe('recorded')
		expect(logger.error).toHaveBeenCalledWith(
			'LTI AGS score submission failed',
			expect.objectContaining({ message: 'AGS line item has an invalid score maximum' })
		)
	})
	test('resolveAgsLineItem errors when an AGS line item has an negative maximum score', async () => {
		const context = {
			idToken: { services: { assignmentAndGrades: { lineItemId: 'ags-line-item-id' } } },
			grading: {
				isAvailable: () => true,
				getLineItemById: jest.fn().mockResolvedValue({ scoreMaximum: -1 }),
				submitScore: jest.fn()
			}
		}
		mockLti13Provider = { getLaunchContext: jest.fn().mockResolvedValue(context) }

		const now = moment().toISOString()
		mockAssessmentScoreDBCalls(100)

		db.oneOrNone.mockReset()
		db.oneOrNone
			.mockResolvedValueOnce(null) // no prior successful send
			.mockResolvedValueOnce({
				id: 'lti13-launch-id',
				data: {
					obojoboLti1p3: {
						launchContext: 'signed-launch-context',
						lineItemId: 'ags-line-item-id',
						scoreImportable: true
					},
					'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
						lineitem: 'ags-line-item-id'
					}
				},
				lti_key: 'canvas-client-id',
				created_at: now,
				draft_content_id: 'content-id'
			})

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('error_replace_result_failed')
		expect(result.gradebookStatus).toBe('error_newer_assessment_score_unsent')
		expect(result.dbStatus).toBe('recorded')
		expect(logger.error).toHaveBeenCalledWith(
			'LTI AGS score submission failed',
			expect.objectContaining({ message: 'AGS line item has an invalid score maximum' })
		)
	})

	test('sendAgsScore errors when a launch has no launch context', async () => {
		const context = {
			idToken: { services: { assignmentAndGrades: { lineItemId: 'ags-line-item-id' } } },
			grading: {
				isAvailable: () => true,
				getLineItemById: jest.fn(),
				submitScore: jest.fn()
			}
		}
		mockLti13Provider = { getLaunchContext: jest.fn().mockResolvedValue(context) }

		const now = moment().toISOString()
		mockAssessmentScoreDBCalls(100)

		db.oneOrNone.mockReset()
		db.oneOrNone
			.mockResolvedValueOnce(null) // no prior successful send
			.mockResolvedValueOnce({
				id: 'lti13-launch-id',
				data: {
					obojoboLti1p3: {
						launchContext: null,
						lineItemId: 'ags-line-item-id',
						scoreImportable: true
					},
					'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
						lineitem: 'ags-line-item-id'
					}
				},
				lti_key: 'canvas-client-id',
				created_at: now,
				draft_content_id: 'content-id'
			})

		const result = await lti.sendHighestAssessmentScore(
			'user-id',
			{ draftId: 'draft-id', contentId: 'content-id' },
			'assessment-id',
			false,
			'resource-link-id'
		)

		expect(result.status).toBe('error_replace_result_failed')
		expect(result.gradebookStatus).toBe('error_newer_assessment_score_unsent')
		expect(result.dbStatus).toBe('recorded')
		expect(logger.error).toHaveBeenCalledWith(
			'LTI AGS score submission failed',
			expect.objectContaining({ message: 'No launch found' })
		)
	})
})
