const router = require('express').Router() //eslint-disable-line new-cap
const ltiLaunch = oboRequire('server/express_lti_launch')
const { requireCanViewEditor } = oboRequire('server/express_validators')

const passLti13LaunchToProvider = (req, res, next) => {
	if (typeof req.body?.id_token === 'string' && typeof req.body?.state === 'string') {
		return next('route')
	}
	next()
}

// Canvas LMS Course Navigation launch
// mounted as /lti/canvas/course_navigation
router
	.route('/canvas/course_navigation')
	.post([passLti13LaunchToProvider, ltiLaunch.courseNavlaunch, requireCanViewEditor])
	.post((req, res) => res.redirect('/dashboard'))

// route /lti/canvas/resource_selection moved to obojobo-module-selector
// route /lti/canvas/editor_button moved to obojobo-module-selector

module.exports = router
