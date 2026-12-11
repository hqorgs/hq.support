import { createNativeDesktopAgentHandler } from './local-discovery'

export default createNativeDesktopAgentHandler({
  service: 'hqsupport',
  defaultUrl: 'https://hq.support',
  defaultName: 'HQ.support',
  urlKeys: ['HQ_SUPPORT_URL', 'SUPPORT_URL'],
  readKeyKeys: ['HQ_SUPPORT_READ_KEY', 'HQ_SUPPORT_API_KEY', 'SUPPORT_READ_KEY', 'SUPPORT_API_KEY'],
  projectKeys: ['HQ_SUPPORT_PROJECT_ID', 'HQ_SUPPORT_PROJECT', 'SUPPORT_PROJECT_ID', 'SUPPORT_PROJECT'],
})
