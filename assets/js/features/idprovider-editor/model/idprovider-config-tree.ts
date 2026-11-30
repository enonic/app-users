import {
  normalizeFormValueTypes,
  pruneUnselectedOptionData,
  seedFormDefaults,
  validateForm,
} from '@enonic/input-types';
import { PropertyTree } from '@enonic/input-types/data';
import type { Form } from '@enonic/input-types/schema';
import type { PropertyTreeJson } from '@enonic/ui-types';

import { CONFIG_INPUT_TYPES } from './idprovider-config-types';

/**
 * The tree the dialog edits: the stored values in the types the form declares now, and the form's defaults
 * where nothing is stored.
 */
export function openConfigTree(form: Form, config: PropertyTreeJson): PropertyTree {
  const tree = PropertyTree.fromJson(config);
  normalizeFormValueTypes(form, tree.getRoot(), { registry: CONFIG_INPUT_TYPES });
  seedFormDefaults(form, tree.getRoot(), { registry: CONFIG_INPUT_TYPES });
  return tree;
}

export function isConfigValid(form: Form, tree: PropertyTree): boolean {
  return validateForm(form, tree.getRoot(), { registry: CONFIG_INPUT_TYPES }).isValid;
}

/**
 * Whether the tree now writes anything other than `opened`, the tree as the dialog opened it. Both sides
 * come out of `PropertyTree.toJson`, which writes a tree the same way every time.
 */
export function isConfigChanged(tree: PropertyTree, opened: PropertyTreeJson): boolean {
  return JSON.stringify(savedConfigOf(tree)) !== JSON.stringify(opened);
}

/**
 * The tree as it is written: an option set's deselected options leave their data behind, and so does an
 * item set nobody added.
 */
export function savedConfigOf(tree: PropertyTree): PropertyTreeJson {
  const copy = PropertyTree.fromJson(tree.toJson());
  pruneUnselectedOptionData(copy.getRoot());
  return withoutUnaddedSets(copy.toJson());
}

// ! The server stores a `PropertySet` without values as a null set, and the application bound to the
// ! provider reads that back as an empty object: a set it takes for added (#2961).
function withoutUnaddedSets(properties: PropertyTreeJson): PropertyTreeJson {
  return properties
    .filter(({ type, values }) => type !== 'PropertySet' || values.length > 0)
    .map((property) => ({
      ...property,
      values: property.values.map((value) =>
        value.set === undefined ? value : { ...value, set: withoutUnaddedSets(value.set) },
      ),
    }));
}
