/* Common message selector view, extracted from the mature ChatGPT UI. */
(function(root){'use strict';
  function render({list,rows,chat,isSelected,expanded,isCurrent,onSelect,isFileSelected,onFileSelect}){
    const E=root.ChatArchiveExportSelection;
    const scroll=list.scrollTop,pageScroll=document.scrollingElement?.scrollTop||0;
    const focused=document.activeElement,focusRow=focused?.closest?.('.message-row')?.dataset.rowId;
    const focusFile=focused?.dataset?.fileId,focusKind=focused?.classList?.contains('message-checkbox')?'input':'summary';
    list.replaceChildren();
    
    const messagesById=new Map(chat.messages.map(m=>[m.id,m]));
    for(const row of rows){
      const wrapper=document.createElement('div');wrapper.className='message-row';wrapper.dataset.eligible=String(row.eligible);wrapper.dataset.rowId=row.id;wrapper.dataset.role=row.role;
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='message-checkbox';
      const textEligible=row.textIds?row.textIds.length>0:row.eligible;checkbox.checked=textEligible&&isSelected(row);checkbox.disabled=!textEligible;
      checkbox.setAttribute('aria-label',`Select ${row.role==='question'?'question':'answer'}: ${String(row.preview||'Attachment').slice(0,160)}`);checkbox.title=textEligible?'Include text and enabled Thinking; files are selected separately.':'Excluded by content settings.';
      checkbox.addEventListener('change',()=>{if(!isCurrent())return;onSelect(row,checkbox.checked);});
      const detail=document.createElement('details');detail.className='message-copy';detail.open=expanded.has(row.id);
      detail.addEventListener('toggle',()=>{if(!isCurrent())return;detail.open?expanded.add(row.id):expanded.delete(row.id);if(detail.open)fillPreview();});
      const summary=document.createElement('summary');
      summary.setAttribute('aria-label',`Preview ${row.role}: ${row.preview}`);summary.title='Expand or collapse the message preview.';
      const snippet=document.createElement('span');snippet.className='message-snippet';snippet.textContent=String(row.preview||'Attachment without text').slice(0,280);
      const meta=document.createElement('span');meta.className='message-meta';meta.textContent=[row.hasThinking?'Thinking available':'',row.attachmentCount?row.attachmentCount+' file references':'',!row.eligible?'Excluded by content settings':''].filter(Boolean).join(' · ');
      snippet.title=String(row.preview||'');
      summary.append(snippet);detail.append(summary);
      const preview=document.createElement('div');preview.className='message-preview';
      // Populate text only when expanded, in original message order.
      // Selection still contains the entire logical response (including Thinking).
      const fillPreview=()=>{
        if(preview.textContent)return;
        const messages=row.messageIds.map(id=>messagesById.get(id)).filter(Boolean);
        const names=[...new Set(messages.flatMap(m=>m.attachments||[]).map(a=>a.name||a.fileId||'Unnamed file'))];
        const text=E.previewText(messages);
        const hasBody=messages.some(m=>m.role===(row.role==='question'?'user':'assistant')&&E.textOf(m).trim());
        preview.textContent=[text,...(hasBody?names.map(name=>'File: '+name):[])].join('\n\n');
      };
      summary.addEventListener('click',()=>{if(!detail.open)fillPreview();});
      if(detail.open)fillPreview();
      detail.append(preview);if(meta.textContent)detail.append(meta);const content=document.createElement('div');content.className='message-choice-content';content.append(detail);
      if(row.files?.length&&onFileSelect){const files=document.createElement('div');files.className='message-file-choices';for(const f of row.files){const label=document.createElement('label');label.className='message-file-choice';const input=document.createElement('input');input.type='checkbox';input.className='message-file-checkbox';input.dataset.fileId=f.id;input.checked=f.enabled&&isFileSelected(f);input.disabled=!f.enabled;input.setAttribute('aria-label','Include file: '+f.name);input.addEventListener('change',()=>{if(isCurrent())onFileSelect(f,input.checked);});const name=document.createElement('span');name.textContent=f.name;name.title=f.origin+(f.available?' · Original reference':' · Original locator unavailable');label.append(input,name);files.append(label);}content.append(files);}
      wrapper.append(checkbox,row.files?.length?content:detail);list.append(wrapper);
    }
    if(!rows.length){const empty=document.createElement('p');empty.className='empty-state';empty.textContent='No selectable messages were returned.';list.append(empty);}
    list.scrollTop=scroll;if(document.scrollingElement)document.scrollingElement.scrollTop=pageScroll;
    if(focusRow){const row=[...list.children].find(node=>node.dataset?.rowId===focusRow);(focusFile?row?.querySelector('[data-file-id="'+focusFile+'"]'):row?.querySelector(focusKind))?.focus({preventScroll:true});}
  }
  root.CAEUIMessageList={render};
})(globalThis);
