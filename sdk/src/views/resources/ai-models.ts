import { AI_LIFECYCLES } from '../../ai-runtime.js'
import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  flagField,
  nameColumn,
  numberField,
  relationField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** Models that should not start new work. */
const RETIRED = ['legacy', 'deprecated', 'retired']

/** The models of the AI catalogue. */
export const aiModelViews = defineResourceViews({
  resource: 'projects.ai-models',
  label: 'AI models',
  fields: [
    textField('Model', 'name', 'Name'),
    choiceField('Model', 'lifecycle', 'Lifecycle', AI_LIFECYCLES),
    relationField('Model', 'developer', 'Developer', undefined, {
      groupable: true,
    }),
    relationField('Model', 'family', 'Family'),
    relationField('Model', 'harness', 'Harness'),
    flagField('Abilities', 'tools', 'Uses tools'),
    flagField('Abilities', 'reasoning', 'Reasons'),
    flagField('Abilities', 'imageInput', 'Reads images'),
    flagField('Abilities', 'textOutput', 'Writes text'),
    flagField('Abilities', 'openWeights', 'Open weights'),
    numberField('Model', 'contextWindow', 'Context window'),
    dateField('releasedAt', 'Released'),
  ],
  columns: [
    nameColumn('model', 'Model', 'name', 300),
    column('developer', 'Developer', 112, { field: 'developer' }),
    column('family', 'Family', 104, { field: 'family' }),
    column('efforts', 'Efforts', 120),
    column('context', 'Context', 104, {
      field: 'contextWindow',
      align: 'right',
    }),
    column('price', 'API price / 1M', 152, { align: 'right' }),
    column('used', 'Used in 30 days', 160, { align: 'right' }),
    extraColumn('lifecycle', 'Lifecycle', 112, { field: 'lifecycle' }),
    extraColumn('released', 'Released', 128, { field: 'releasedAt' }),
  ],
  sortable: ['releasedAt', 'name', 'contextWindow'],
  defaultSort: [{ field: 'releasedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active models', 'Models you can start new work with.', [
      { field: 'lifecycle', operator: 'is-none-of', value: RETIRED },
    ]),
    listView(
      'retired',
      'Retired models',
      'Models that are legacy, deprecated or retired.',
      [isAnyOf('lifecycle', ...RETIRED)]
    ),
    listView('all', 'All models', 'Every model in the catalogue.', undefined, {
      columns: [
        'model',
        'lifecycle',
        'developer',
        'family',
        'efforts',
        'context',
        'price',
        'used',
      ],
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
