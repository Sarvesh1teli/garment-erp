import { BomMaster } from '../../shared/BomMaster';
import { FabricConsumptionMaster } from '../../shared/FabricConsumptionViews';
import { useJobWork } from '../../shared/JobWorkContext';

import { operationCompleted, operationAvailable, jobStatus } from '../../shared/productionJobs';

import { createPortal } from 'react-dom';

import { advanceUsedInSalary } from '../../shared/advanceProtection';

import { SalarySmsAction } from '../../shared/GarmentReceiptSmsActions';

import { GarmentTypesMaster, useGarmentTypes } from '../../shared/GarmentTypes';

import { useEffect, useMemo, useRef, useState } from 'react';

import { AlertTriangle, BarChart3, Calculator, CheckCircle2, ClipboardList, Eye, Pencil, Plus, Printer, ReceiptText, RotateCcw, Save, Search, Settings, Tag, Trash2, WalletCards, X } from 'lucide-react';

import type React from 'react';

import type { AdvanceEntry, AttendanceEntry, Employee, GarmentPrice, LeaveDeductionMode, SalaryPayment, WorkEntry, WorkType } from '../../shared/types';

import type { CompanySettings } from '../settings/SettingsPage';

import { deleteSalaryPayment } from '../../shared/api';

import { defaultGarmentPrices, defaultWorkTypes } from '../../shared/defaults';

import { CompanyPrintHeader, PrintPreview, SalaryPrintFooter, SalaryPrintHeader, Stats, Table } from '../../shared/ui';

import { inRange, money, useStoredState, workTypeCode } from '../../shared/utils';



export function WagePage({allowReports=true,mastersOnly=false,employees,workTypes,setWorkTypes,advances,setAdvances,workEntries,setWorkEntries,workTypeHistory,setWorkTypeHistory,salaryHistory,setSalaryHistory,attendance,company,garmentPrices:propGarmentPrices,setGarmentPrices:propSetGarmentPrices}:{allowReports?:boolean;mastersOnly?:boolean;employees:Employee[];workTypes:WorkType[];setWorkTypes:React.Dispatch<React.SetStateAction<WorkType[]>>;advances:AdvanceEntry[];setAdvances:React.Dispatch<React.SetStateAction<AdvanceEntry[]>>;workEntries:WorkEntry[];setWorkEntries:React.Dispatch<React.SetStateAction<WorkEntry[]>>;workTypeHistory:string[][];setWorkTypeHistory:React.Dispatch<React.SetStateAction<string[][]>>;salaryHistory:SalaryPayment[];setSalaryHistory:React.Dispatch<React.SetStateAction<SalaryPayment[]>>;attendance?:AttendanceEntry[];company:CompanySettings;garmentPrices?:GarmentPrice[];setGarmentPrices?:React.Dispatch<React.SetStateAction<GarmentPrice[]>>}){

  const [from,setFrom]=useState(()=>{const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`});

  const [to,setTo]=useState(()=>new Date().toISOString().slice(0,10));

  const [employeeId,setEmployeeId]=useState('');

  const [recover,setRecover]=useState(0);

  const [roundOffAdjustment,setRoundOffAdjustment]=useState(0);

  const [mode,setMode]=useState<'Cash'|'UPI'|'Bank'>('Cash');

  const [wageTab,setWageTab]=useState<'work'|'advance'|'salary'|'history'|'masters'|'reports'>(mastersOnly?'masters':'work');

  const [masterSubTab,setMasterSubTab]=useState<'work-type'|'rate-history'|'garment-price'|'garment-types'|'fabric-consumption'|'bom'>('work-type');

  const [storedGarmentPrices,setStoredGarmentPrices]=useStoredState<GarmentPrice[]>('garment-prices',defaultGarmentPrices);

  const garmentPrices=propGarmentPrices??storedGarmentPrices;

  const setGarmentPrices=propSetGarmentPrices??setStoredGarmentPrices;

  const [garmentPricePage,setGarmentPricePage]=useState(1);

  const [garmentPricePageSize,setGarmentPricePageSize]=useState(10);

  const [garmentPriceSearch,setGarmentPriceSearch]=useState('');

  const [priceGender,setPriceGender]=useState('All'),[priceSize,setPriceSize]=useState('All');

  const [garmentPriceFilterGarment,setGarmentPriceFilterGarment]=useState('All');

  const [garmentPriceFilterQuality,setGarmentPriceFilterQuality]=useState('All');

  const catalog=useGarmentTypes();

  const [newGarmentPrice,setNewGarmentPrice]=useState<Omit<GarmentPrice,'id'>>({gender:'Common',status:'Active',quality:'Standard',garmentType:'Shirt',size:'28',price:0,remarks:''});

  const [editingPriceId,setEditingPriceId]=useState<string|null>(null);

  const [editGarmentPriceDraft,setEditGarmentPriceDraft]=useState<GarmentPrice|null>(null);

  const [garmentPriceSuccess,setGarmentPriceSuccess]=useState('');

  const [workTypePage,setWorkTypePage]=useState(1);

  const [workTypeSearch,setWorkTypeSearch]=useState('');
  const [workTypeStatus,setWorkTypeStatus]=useState('');
  const [workTypePageSize,setWorkTypePageSize]=useState(10);

  const [workReportPage,setWorkReportPage]=useState(1);

  const [workReportPageSize,setWorkReportPageSize]=useState(5);

  const [summaryPage,setSummaryPage]=useState(1);

  const [summaryPageSize,setSummaryPageSize]=useState(5);

  const [breakdownPage,setBreakdownPage]=useState(1);

  const [breakdownPageSize,setBreakdownPageSize]=useState(5);

  const [lastGeneratedSalary,setLastGeneratedSalary]=useState<SalaryPayment|null>(null);

  const [salarySaved,setSalarySaved]=useState(false);

  const [confirmRecordAgain,setConfirmRecordAgain]=useState(false);

  const [salaryDeleted,setSalaryDeleted]=useState('');

  const [deleteTarget,setDeleteTarget]=useState<SalaryPayment|null>(null);

  const [masterAuth,setMasterAuth]=useState({username:'',password:''});

  const [masterError,setMasterError]=useState('');

  const [masterBusy,setMasterBusy]=useState(false);

  const payLock=useRef(false);

  const [workTypeDrafts,setWorkTypeDrafts]=useState<Record<string,WorkType>>({});

  const [menuPos,setMenuPos]=useState<{key:string;x:number;y:number}|null>(null);

  const [viewEntry,setViewEntry]=useState<(WorkEntry&{workType:WorkType;amount:number})|null>(null);

  const [editEntry,setEditEntry]=useState<(WorkEntry&{workType:WorkType;amount:number})|null>(null);

  const [editForm,setEditForm]=useState<{date:string;workTypeId:string;quantity:number;remarks:string}|null>(null);

  const [deleteEntry,setDeleteEntry]=useState<(WorkEntry&{workType:WorkType;amount:number})|null>(null);

  const [showAddWorkType,setShowAddWorkType]=useState(false);
  useEffect(()=>{if(!showAddWorkType)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setShowAddWorkType(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[showAddWorkType]);
  const emptyWorkType=()=>({key:crypto.randomUUID(),code:'',name:'',rate:0,unit:'piece',status:'Active' as 'Active'|'Inactive'});
  const [newWorkTypes,setNewWorkTypes]=useState(()=>[emptyWorkType()]);
  const [workTypeAddError,setWorkTypeAddError]=useState('');
  const updateNewWorkType=(key:string,patch:Partial<ReturnType<typeof emptyWorkType>>)=>{setNewWorkTypes(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));setWorkTypeAddError('')};

  const [confirmAdvanceDelete,setConfirmAdvanceDelete]=useState<AdvanceEntry|null>(null);

  const [advanceModal,setAdvanceModal]=useState<'add'|'edit'|'view'|null>(null);

  const [advanceEditId,setAdvanceEditId]=useState<string|null>(null),[advanceAction,setAdvanceAction]=useState<string|null>(null),[advanceMenuPos,setAdvanceMenuPos]=useState({top:0,left:0}),[advanceNotice,setAdvanceNotice]=useState('');

  const [advanceForm,setAdvanceForm]=useState({date:new Date().toISOString().slice(0,10),employeeId:'',amount:0,mode:'Cash' as 'Cash'|'UPI'|'Bank',remarks:''});

  const jobWork=useJobWork();

  const [workSubTab,setWorkSubTab]=useState<'entry'|'history'>('entry');
  const [workJobId,setWorkJobId]=useState('');

  const [workOperationId,setWorkOperationId]=useState('');

  const [workLinkMessage,setWorkLinkMessage]=useState('');

  const [correctionReason,setCorrectionReason]=useState('');

  const linkedSave=useRef<object|null>(null);

  const selectedWorkJob=jobWork?.jobs.find(job=>job.id===workJobId);

  const availableOperations=selectedWorkJob?.operations.filter(operation=>operationCompleted(selectedWorkJob,operation.id)<operation.target)||[];

  const [workForm,setWorkForm]=useState({date:new Date().toISOString().slice(0,10),employeeId:'',workTypeId:'',quantity:0,remarks:''});

  const [showSalaryPrint,setShowSalaryPrint]=useState(false);

  const [showWorkBreakdown,setShowWorkBreakdown]=useState(false);

  const [showWorkBreakdownPrint,setShowWorkBreakdownPrint]=useState(false);

  const [printReportIndex,setPrintReportIndex]=useState<number|null>(null);

  const [breakdownShowRate,setBreakdownShowRate]=useState(true);

  const [viewHistory,setViewHistory]=useState<SalaryPayment|null>(null);

  const [leaveDays,setLeaveDays]=useState(0);

  const [leaveDeductionMode,setLeaveDeductionMode]=useState<LeaveDeductionMode>('None');

  const [manualDeduction,setManualDeduction]=useState(0);

  const [showSalaryPayment,setShowSalaryPayment]=useState(false);

  const [openHistoryAction,setOpenHistoryAction]=useState<string|null>(null);

  const [historyDropdownPos,setHistoryDropdownPos]=useState<{top:number;left:number}|null>(null);

  const [openPriceAction,setOpenPriceAction]=useState<string|null>(null);

  const [priceDropdownPos,setPriceDropdownPos]=useState<{top:number;left:number}|null>(null);

  const [viewPrice,setViewPrice]=useState<GarmentPrice|null>(null);



  useEffect(()=>{

    const handleClose=()=>{

      setOpenHistoryAction(null);

      setHistoryDropdownPos(null);

      setOpenPriceAction(null);

      setPriceDropdownPos(null);

    };

    window.addEventListener('click',handleClose);

    window.addEventListener('scroll',handleClose,true);

    return ()=>{

      window.removeEventListener('click',handleClose);

      window.removeEventListener('scroll',handleClose,true);

    };

  },[]);

  

  const selectedEmp=employees.find(e=>e.id===employeeId);

  const salaryType=selectedEmp?.salaryType||'Piece Rate';



  // Auto-sync attendance absent days when employee, date range, or attendance changes

  useEffect(()=>{

    if(!employeeId||salaryType!=='Fixed Monthly')return;

    const periodAttendance=(attendance||[]).filter(a=>a.employeeId===employeeId&&inRange(a.date,from,to));

    const absentDays=periodAttendance.filter(a=>a.status==='Absent'||a.status==='Leave').length;

    const halfDays=periodAttendance.filter(a=>a.status==='Half Day').length*0.5;

    const totalAbsences=absentDays+halfDays;

    setLeaveDays(totalAbsences);

    if(totalAbsences>0){

      setLeaveDeductionMode('Auto');

    }

  },[employeeId,from,to,attendance,salaryType]);



  const employee=employees.find(e=>e.id===employeeId)||{id:'',name:'No staff selected',mobile:'',address:'',joiningDate:'',type:'Labour',status:'Active'};

  const activeStaff=employees.filter(e=>e.status==='Active');

  const activeWorkTypes=workTypes.filter(w=>w.status==='Active');

  useEffect(()=>{setWorkForm(form=>({...form,employeeId}));setAdvanceForm(form=>({...form,employeeId}))},[employeeId]);

  const periodWork=workEntries.filter(w=>w.employeeId===employeeId&&inRange(w.date,from,to));

  const workRows=periodWork.map(w=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId)!;return {...w,workType:{...wt,rate:w.rateSnapshot??wt.rate},amount:w.quantity*(w.rateSnapshot??wt.rate)}});

  const summary=useMemo(()=>workTypes.map(wt=>{const rows=workRows.filter(w=>w.workTypeId===wt.id);const qty=rows.reduce((a,b)=>a+b.quantity,0);return {name:`${workTypeCode(wt)} - ${wt.name}`,qty,rate:rows[0]?.workType.rate??wt.rate,mixed:new Set(rows.map(row=>row.workType.rate)).size>1,amount:rows.reduce((total,row)=>total+row.amount,0)}}).filter(x=>x.qty>0),[workTypes,workRows]);

  const updateWorkTypeDraft=(workType:WorkType,changes:Partial<WorkType>)=>setWorkTypeDrafts(current=>{const base=current[workType.id]||workType;return {...current,[workType.id]:{...base,...changes,rate:changes.rate===undefined?base.rate:Number(changes.rate)}}});

  const clearWorkTypeDraft=(id:string)=>setWorkTypeDrafts(current=>{const next={...current};delete next[id];return next});

  const saveWorkType=(id:string)=>{const draft=workTypeDrafts[id];const original=workTypes.find(w=>w.id===id);if(!draft||!original||!draft.name.trim())return;const clean={...draft,name:draft.name.trim(),code:String(draft.code||'').trim(),unit:String(draft.unit||'piece').trim(),rate:Number(draft.rate)||0};const changed=['name','code','rate','unit','status'].filter(key=>String(original[key as keyof WorkType]??'')!==String(clean[key as keyof WorkType]??''));if(changed.length){setWorkTypes(current=>current.map(w=>w.id===id?clean:w));setWorkTypeHistory(history=>[[new Date().toLocaleString(),`${workTypeCode(original)} - ${original.name}`,changed.join(', '),money(Number(original.rate)),money(Number(clean.rate)),clean.status],...history])}clearWorkTypeDraft(id)};

  const deleteWorkType=(workType:WorkType)=>{const usedCount=workEntries.filter(entry=>entry.workTypeId===workType.id).length;if(usedCount){window.alert(`${workTypeCode(workType)} - ${workType.name} is used in ${usedCount} daily work entr${usedCount===1?'y':'ies'}. Please mark it Inactive instead of deleting.`);return}if(!window.confirm(`Delete work type ${workTypeCode(workType)} - ${workType.name}?`))return;setWorkTypes(current=>current.filter(w=>w.id!==workType.id));clearWorkTypeDraft(workType.id);setWorkTypeHistory(history=>[[new Date().toLocaleString(),`${workTypeCode(workType)} - ${workType.name}`,'Deleted',money(workType.rate),'-',workType.status],...history])};

  const startEditEntry=(entry:WorkEntry&{workType:WorkType;amount:number})=>{setCorrectionReason('');setWorkLinkMessage('');setEditEntry(entry);setEditForm({date:entry.date,workTypeId:entry.workTypeId,quantity:entry.quantity,remarks:entry.remarks})};

  const saveEditedEntry=()=>{

    if(!editEntry||!editForm||!editForm.workTypeId||editForm.quantity<=0)return;

    try {

      if(editEntry.jobId){

        if(!jobWork)throw Error('Job work is unavailable.');

        jobWork.correctWork(editEntry,{date:editForm.date,quantity:Number(editForm.quantity)},correctionReason);

      }else{

        const updated={...editEntry,...editForm,quantity:Number(editForm.quantity)};

        setWorkEntries(current=>current.map(w=>w.id===updated.id?updated:w));

      }

      setEditEntry(null);setEditForm(null);setWorkLinkMessage('');

    }catch(error){setWorkLinkMessage((error as Error).message)}

  };

  const confirmDeleteEntry=()=>{

    if(!deleteEntry)return;

    try {

      if(deleteEntry.jobId){

        if(!jobWork)throw Error('Job work is unavailable.');

        jobWork.correctWork(deleteEntry,null,correctionReason);

      }else setWorkEntries(current=>current.filter(w=>w.id!==deleteEntry.id));

      setDeleteEntry(null);setWorkLinkMessage('');

    }catch(error){setWorkLinkMessage((error as Error).message)}

  };

  const addWorkType=()=>{
    if(newWorkTypes.some(row=>!row.name.trim()||!row.unit.trim()||!Number.isFinite(row.rate)||row.rate<0)){setWorkTypeAddError('Enter a work type name, unit and valid rate for every row.');return;}
    const created:WorkType[]=[];
    for(const row of newWorkTypes){created.push({id:nextEntryId([...workTypes,...created],'WT'),code:row.code.trim()||String(workTypes.length+created.length+1),name:row.name.trim(),rate:row.rate,unit:row.unit.trim(),status:row.status})}
    setWorkTypes(current=>[...current,...created]);
    setWorkTypeHistory(history=>[...created.map(row=>[new Date().toLocaleString(),`${workTypeCode(row)} - ${row.name}`,'Created','-',money(row.rate),row.status]),...history]);
    setNewWorkTypes([emptyWorkType()]);setWorkTypeAddError('');setShowAddWorkType(false);
  };

  const nextEntryId=(entries:ReadonlyArray<{id?:string}>,prefix:string)=>`${prefix}-${String(entries.reduce((max,entry)=>{const n=Number(String(entry.id||'').replace(/\D/g,''));return Number.isFinite(n)&&n>max?n:max},0)+1).padStart(3,'0')}`;

  const advanceUsed=(advance:AdvanceEntry)=>advanceUsedInSalary(advance,salaryHistory);

  const openAdvance=(entry?:AdvanceEntry,view=false)=>{setAdvanceAction(null);setAdvanceNotice('');setAdvanceEditId(entry?.id||null);setAdvanceForm(entry?{date:entry.date,employeeId:entry.employeeId,amount:entry.amount,mode:entry.mode,remarks:entry.remarks}:{date:new Date().toISOString().slice(0,10),employeeId,amount:0,mode:'Cash',remarks:''});setAdvanceModal(entry?(view?'view':'edit'):'add');};

  const deleteAdvance=(entry:AdvanceEntry)=>{setAdvanceAction(null);if(advanceUsed(entry)){setAdvanceNotice('This advance is already used in a recorded salary and cannot be deleted.');return;}setConfirmAdvanceDelete(entry);};

  const addAdvance=()=>{if(!advanceForm.employeeId||!advanceForm.date||!Number.isFinite(advanceForm.amount)||advanceForm.amount<=0){setAdvanceNotice('Select an employee, date and advance amount greater than zero.');return;}const existing=advances.find(row=>row.id===advanceEditId);if(existing&&advanceUsed(existing)){setAdvanceNotice('This advance is already used in a recorded salary and cannot be edited.');return;}setAdvances(current=>existing?current.map(row=>row.id===existing.id?{...row,...advanceForm,amount:Number(advanceForm.amount)}:row):[{id:nextEntryId(current,'ADV'),...advanceForm,amount:Number(advanceForm.amount)},...current]);setAdvanceModal(null);setAdvanceNotice(existing?'Advance updated.':'Advance added.');};



  const addWorkEntry=()=>{

    if(!workForm.employeeId||!workForm.workTypeId||!Number.isFinite(workForm.quantity)||workForm.quantity<=0){setWorkLinkMessage('Select an employee, work type and quantity greater than zero.');return}

    try {

      if(workJobId){

        if(linkedSave.current===workForm)return;

        const workType=activeWorkTypes.find(row=>row.id===workForm.workTypeId);

        if(!jobWork||!selectedWorkJob||!workOperationId||!workType||!activeStaff.some(row=>row.id===workForm.employeeId))throw Error('Select a job operation, active employee and active salary work type.');

        jobWork.saveProgress(workJobId,{id:crypto.randomUUID(),operationId:workOperationId,employeeName:activeStaff.find(row=>row.id===workForm.employeeId)?.name||'',createdAt:new Date().toISOString(),date:workForm.date,employeeId:workForm.employeeId,quantity:Number(workForm.quantity),remarks:workForm.remarks,salary:{workTypeId:workType.id,name:workType.name,code:workType.code,rate:workType.rate,unit:workType.unit}});

        linkedSave.current=workForm;

      }else setWorkEntries(current=>[{id:nextEntryId(current,'DW'),...workForm,quantity:Number(workForm.quantity)},...current]);

      setEmployeeId(workForm.employeeId);setWorkForm({...workForm,quantity:0,remarks:''});setWorkLinkMessage('Work saved.');

    }catch(error){setWorkLinkMessage((error as Error).message)}

  };



  const totalProduction=periodWork.reduce((a,w)=>a+w.quantity,0);

  const periodAttendance = useMemo(() => {

    return (attendance || []).filter(a => a.employeeId === employeeId && inRange(a.date, from, to));

  }, [attendance, employeeId, from, to]);

  const attendancePresentDays = periodAttendance.filter(a => a.status === 'Present').length;

  const attendanceHalfDays = periodAttendance.filter(a => a.status === 'Half Day').length * 0.5;

  const attendanceWorkedDays = attendancePresentDays + attendanceHalfDays;

  const workedDaysCount = attendanceWorkedDays > 0 ? attendanceWorkedDays : new Set(periodWork.map(w => w.date)).size;

  const pieceWorkTotal=summary.reduce((a,b)=>a+b.amount,0);

  const fixedMonthlySalary=selectedEmp?.monthlySalary||0;

  const dailyWageRate=selectedEmp?.dailyRate||0;

  

  const autoLeaveDeduction=Math.round(leaveDays*(fixedMonthlySalary/30));

  const leaveDeductionAmount=leaveDeductionMode==='Auto'?autoLeaveDeduction:leaveDeductionMode==='Manual'?manualDeduction:0;

  const grossBeforeDeduction=salaryType==='Fixed Monthly'?fixedMonthlySalary:salaryType==='Daily Wage'?(dailyWageRate*workedDaysCount):pieceWorkTotal;

  const totalWork=Math.max(0,grossBeforeDeduction-(salaryType==='Fixed Monthly'?leaveDeductionAmount:0));



  const advancesBefore=advances.filter(a=>a.employeeId===employeeId&&a.date<from).reduce((a,b)=>a+b.amount,0);

  const priorRecoveries=salaryHistory.filter(s=>s.employeeId===employeeId&&s.to<from).reduce((a,b)=>a+b.recover,0);

  const openingAdvance=Math.max(0,advancesBefore-priorRecoveries);

  const advanceDuring=advances.filter(a=>a.employeeId===employeeId&&inRange(a.date,from,to)).reduce((a,b)=>a+b.amount,0);

  const pendingAdvance=openingAdvance+advanceDuring;

  const maxRecover=Math.min(totalWork,pendingAdvance);

  const safeRecover=Math.min(Math.max(0,recover),maxRecover);

  const netPayable=Math.round((totalWork-safeRecover+roundOffAdjustment)*100)/100;

  const closingAdvance=pendingAdvance-safeRecover;

  const ledger=[

    ...advances.filter(a=>a.employeeId===employeeId&&a.date<=to).map(a=>({date:a.date,type:'Advance Given',amount:a.amount,delta:a.amount})),

    ...salaryHistory.filter(s=>s.employeeId===employeeId&&s.to<=to).map(s=>({date:s.paidDate,type:'Advance Recovered',amount:s.recover,delta:-s.recover})),

    {date:to,type:'Current Salary Recovery',amount:safeRecover,delta:-safeRecover}

  ].sort((a,b)=>a.date.localeCompare(b.date));

  let ledgerBalance=0;

  const ledgerRows=ledger.map(l=>{ledgerBalance=Math.max(0,ledgerBalance+l.delta);return [l.date,l.type,money(l.amount),money(ledgerBalance)]});

  const employeeSalaryRows=[employee].map(e=>{const rows=workEntries.filter(w=>w.employeeId===e.id&&inRange(w.date,from,to));const gross=rows.reduce((sum,w)=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId)!;return sum+w.quantity*(w.rateSnapshot??wt.rate)},0);const adv=advances.filter(a=>a.employeeId===e.id&&a.date<=to).reduce((a,b)=>a+b.amount,0);const rec=safeRecover;return [e.name,money(gross),money(adv),money(rec),money(netPayable)]});

  const wageReports=[

    {title:'Staff-wise salary report',copy:'Gross work, advances, recovery and net payable',headers:['STAFF','WORK AMOUNT','ADVANCE','RECOVERED','NET PAYABLE'],rows:employeeSalaryRows,paged:true},

    {title:'Employee ledger report',copy:'Advance given and recovered balance trail',headers:['DATE','TYPE','AMOUNT','BALANCE ADVANCE'],rows:ledgerRows,paged:true},

    {title:'Work-type-wise production report',copy:`${totalProduction} pieces completed by ${employee.name} between selected dates`,headers:['WORK TYPE','TOTAL QTY','RATE','AMOUNT'],rows:workTypes.map(wt=>{const rows=periodWork.filter(w=>w.workTypeId===wt.id);const qty=rows.reduce((sum,w)=>sum+w.quantity,0);return [`${workTypeCode(wt)} - ${wt.name}`,String(qty),new Set(rows.map(w=>w.rateSnapshot??wt.rate)).size>1?'Mixed rates':money(rows[0]?.rateSnapshot??wt.rate),money(rows.reduce((total,w)=>total+w.quantity*(w.rateSnapshot??wt.rate),0))]}),paged:true},

    {title:'Advance balance report',copy:'Pending advance after selected salary recovery',headers:['EMPLOYEE','ADVANCE GIVEN','RECOVERED','PENDING'],rows:[[employee.name,money(advances.filter(a=>a.employeeId===employeeId&&a.date<=to).reduce((sum,a)=>sum+a.amount,0)),money(safeRecover),money(Math.max(0,advances.filter(a=>a.employeeId===employeeId&&a.date<=to).reduce((sum,a)=>sum+a.amount,0)-safeRecover))]],paged:false}

  ];

  const selectedPrintReport=printReportIndex===null?null:wageReports[printReportIndex];

  const workReportPageCount=Math.max(1,Math.ceil(workRows.length/workReportPageSize));

  const summaryPageCount=Math.max(1,Math.ceil(summary.length/summaryPageSize));

  const pagedWorkRows=workRows.slice((workReportPage-1)*workReportPageSize,workReportPage*workReportPageSize);

  const pagedSummary=summary.slice((summaryPage-1)*summaryPageSize,summaryPage*summaryPageSize);

  const breakdownPageCount=Math.max(1,Math.ceil(workRows.length/breakdownPageSize));

  const safeBreakdownPage=Math.min(breakdownPage,breakdownPageCount);

  const pagedBreakdownRows=workRows.slice((safeBreakdownPage-1)*breakdownPageSize,safeBreakdownPage*breakdownPageSize);

  const filteredWorkTypes=useMemo(()=>workTypes.filter(row=>(!workTypeStatus||row.status===workTypeStatus)&&(!workTypeSearch.trim()||`${row.name} ${workTypeCode(row)} ${row.unit}`.toLowerCase().includes(workTypeSearch.trim().toLowerCase()))),[workTypes,workTypeStatus,workTypeSearch]);
  const workTypePageCount=Math.max(1,Math.ceil(filteredWorkTypes.length/workTypePageSize));

  const safeWorkTypePage=Math.min(Math.max(1,workTypePage),workTypePageCount);

  const pagedWorkTypes=useMemo(()=>{

    const start=(safeWorkTypePage-1)*workTypePageSize;

    return filteredWorkTypes.slice(start,start+workTypePageSize);

  },[filteredWorkTypes,safeWorkTypePage,workTypePageSize]);

  useEffect(()=>{setWorkReportPage(1);setSummaryPage(1);setBreakdownPage(1)},[employeeId,from,to]);

  useEffect(()=>{setMenuPos(null);setViewEntry(null);setEditEntry(null);setEditForm(null);setDeleteEntry(null)},[employeeId,from,to]);

  useEffect(()=>{const close=()=>setMenuPos(null);window.addEventListener('click',close);return()=>window.removeEventListener('click',close)},[]);

  useEffect(()=>{setWorkReportPage(page=>Math.min(page,workReportPageCount));setSummaryPage(page=>Math.min(page,summaryPageCount));setBreakdownPage(page=>Math.min(page,breakdownPageCount));setWorkTypePage(p=>Math.min(Math.max(1,p),workTypePageCount))},[workReportPageCount,summaryPageCount,breakdownPageCount,workTypePageCount]);



  const filteredGarmentPrices = useMemo(() => {

    return garmentPrices.filter(p => {

      if(priceGender!=='All'&&(p.gender||'Common')!==priceGender)return false;

      if(priceSize!=='All'&&p.size!==priceSize)return false;

      if (garmentPriceFilterGarment !== 'All' && p.garmentType !== garmentPriceFilterGarment) return false;

      if (garmentPriceFilterQuality !== 'All' && p.quality !== garmentPriceFilterQuality) return false;

      if (garmentPriceSearch.trim()) {

        const q = garmentPriceSearch.trim().toLowerCase();

        const matches = p.garmentType.toLowerCase().includes(q) ||

          p.size.toLowerCase().includes(q) ||

          p.quality.toLowerCase().includes(q) ||

          String(p.price).includes(q) ||

          (p.remarks || '').toLowerCase().includes(q);

        if (!matches) return false;

      }

      return true;

    });

  }, [garmentPrices, garmentPriceFilterGarment, garmentPriceFilterQuality, garmentPriceSearch,priceGender,priceSize]);



  const garmentPricePageCount = Math.max(1, Math.ceil(filteredGarmentPrices.length / garmentPricePageSize));

  const safeGarmentPricePage = Math.min(Math.max(1, garmentPricePage), garmentPricePageCount);

  const pagedGarmentPrices = useMemo(() => {

    const start = (safeGarmentPricePage - 1) * garmentPricePageSize;

    return filteredGarmentPrices.slice(start, start + garmentPricePageSize);

  }, [filteredGarmentPrices, safeGarmentPricePage, garmentPricePageSize]);



  useEffect(() => {

    setGarmentPricePage(p => Math.min(Math.max(1, p), garmentPricePageCount));

  }, [garmentPricePageCount]);



  const handleAddGarmentPrice = () => {

    try{catalog.add(newGarmentPrice.garmentType);}catch(error){window.alert(error instanceof Error?error.message:'Unable to add garment');return;}

    if (!newGarmentPrice.garmentType.trim() || !newGarmentPrice.size.trim() || newGarmentPrice.price <= 0) {

      window.alert('Please enter Garment Type, Size, and a Price greater than 0.');

      return;

    }

    const id = `GP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const created: GarmentPrice = {

      id,gender:newGarmentPrice.gender||'Common',status:'Active',

      quality: newGarmentPrice.quality.trim() || 'Standard',

      garmentType: newGarmentPrice.garmentType.trim(),

      size: newGarmentPrice.size.trim(),

      price: Number(newGarmentPrice.price),

      remarks: newGarmentPrice.remarks?.trim() || ''

    };

    setGarmentPrices(current => [created, ...current]);

    setNewGarmentPrice(prev => ({ ...prev, price: 0, remarks: '' }));

    setGarmentPriceSuccess(`Added price for ${created.garmentType} (Size ${created.size}) — ${money(created.price)}.`);

    setTimeout(() => setGarmentPriceSuccess(''), 3500);

  };



  const handleSaveEditGarmentPrice = () => {

    if (!editGarmentPriceDraft || !editGarmentPriceDraft.garmentType.trim() || !editGarmentPriceDraft.size.trim() || editGarmentPriceDraft.price <= 0) {

      window.alert('Please enter Garment Type, Size, and a Price greater than 0.');

      return;

    }

    setGarmentPrices(current => current.map(p => p.id === editGarmentPriceDraft.id ? {

      ...editGarmentPriceDraft,

      quality: editGarmentPriceDraft.quality.trim() || 'Standard',

      garmentType: editGarmentPriceDraft.garmentType.trim(),

      size: editGarmentPriceDraft.size.trim(),

      price: Number(editGarmentPriceDraft.price),

      remarks: editGarmentPriceDraft.remarks?.trim() || ''

    } : p));

    setEditingPriceId(null);

    setEditGarmentPriceDraft(null);

    setGarmentPriceSuccess('Garment price updated successfully.');

    setTimeout(() => setGarmentPriceSuccess(''), 3500);

  };



  const handleDeleteGarmentPrice = (item: GarmentPrice) => {

    if (!window.confirm(`Delete price for ${item.garmentType} (Size ${item.size}, ${item.quality}) — ${money(item.price)}?`)) return;

    setGarmentPrices(current => current.filter(p => p.id !== item.id));

    if (editingPriceId === item.id) {

      setEditingPriceId(null);

      setEditGarmentPriceDraft(null);

    }

    setGarmentPriceSuccess(`Deleted price entry for ${item.garmentType} (Size ${item.size}).`);

    setTimeout(() => setGarmentPriceSuccess(''), 3500);

  };

  const renderWorkTypeRow=(w:WorkType)=>{const draft=workTypeDrafts[w.id]||w;const changed=!!workTypeDrafts[w.id];return <div key={w.id} className={changed?'master-row draft-master-row':'master-row'}><input value={draft.name} onChange={e=>updateWorkTypeDraft(w,{name:e.target.value})}/><input value={workTypeCode(draft)} onChange={e=>updateWorkTypeDraft(w,{code:e.target.value})}/><input type="number" min="0" value={draft.rate} onChange={e=>updateWorkTypeDraft(w,{rate:Number(e.target.value)})}/><input value={draft.unit} onChange={e=>updateWorkTypeDraft(w,{unit:e.target.value})}/><select value={draft.status} onChange={e=>updateWorkTypeDraft(w,{status:e.target.value as 'Active'|'Inactive'})}><option>Active</option><option>Inactive</option></select><div className="row-actions"><button className="save-btn" disabled={!changed} onClick={()=>saveWorkType(w.id)}><Save size={14}/> Save</button>{changed&&<button className="outline mini-action" onClick={()=>clearWorkTypeDraft(w.id)}>Cancel</button>}<button className="danger-btn" onClick={()=>deleteWorkType(w)}>Delete</button></div></div>};

  const renderWorkEntryRow=(w:WorkEntry&{workType:WorkType;amount:number})=>{const open=menuPos?.key===w.id;return <tr key={w.id}><td>{w.date}</td><td><strong>{employee.name}</strong></td><td><strong>{workTypeCode(w.workType)} - {w.workType.name}</strong></td><td>{w.quantity}</td><td>{money(w.workType.rate)}</td><td><strong>{money(w.amount)}</strong></td><td>{w.remarks||'-'}</td><td><div className="action-menu"><button className="action-menu-btn" title="Actions" onClick={e=>{e.stopPropagation();if(open){setMenuPos(null)}else{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();setMenuPos({key:w.id,x:Math.min(r.right-132,window.innerWidth-150),y:r.bottom+5})}}}>⋯</button>{open&&<div className="action-menu-drop" style={{left:menuPos.x,top:menuPos.y}} onClick={e=>e.stopPropagation()}><button onClick={()=>{setViewEntry(w);setMenuPos(null)}}><Eye size={14}/> View</button><button onClick={()=>{startEditEntry(w);setMenuPos(null)}}><Pencil size={14}/> Edit</button><button className="danger" onClick={()=>{setCorrectionReason('');setWorkLinkMessage('');setDeleteEntry(w);setMenuPos(null)}}><Trash2 size={14}/> Delete</button></div>}</div></td></tr>};

  const nextSalId=`SAL-${String(salaryHistory.length+1).padStart(3,'0')}`;

  

  const slipDoc=(p:SalaryPayment,no=p.id)=>{

    const emp=employees.find(e=>e.id===p.employeeId)||selectedEmp||{id:'',name:'-',type:'-',mobile:'-',address:'',joiningDate:'',status:'Active' as const,dailyRate:0,monthlySalary:0};

    const daysWorked=p.workedDays??(p.id==='CURRENT'?workedDaysCount:0);

    const st=p.salaryType||(p.id==='CURRENT'?salaryType:'Piece Rate');

    const salaryTypeLabel=st==='Fixed Monthly'?'Fixed Monthly':st==='Daily Wage'?'Daily Wage':'Piece Rate';

    const lDays=p.leaveDays??(p.id==='CURRENT'?leaveDays:0);

    const lDeduct=p.leaveDeductionAmount??(p.id==='CURRENT'?leaveDeductionAmount:0);



    return <div className="tax-doc salary-doc"><SalaryPrintHeader company={company}/><h1>SALARY SLIP</h1><div className="doc-meta salary-meta"><div><b>Slip No</b><span>{no}</span></div><div><b>Pay Period</b><span>{p.from} to {p.to}</span></div><div><b>Salary Type</b><span>{salaryTypeLabel}</span></div><div><b>Days Worked</b><span>{daysWorked} Days</span></div><div><b>Pieces Completed</b><span>{p.pieces} pcs</span></div><div><b>Payment Mode</b><span>{p.mode}</span></div></div><div className="doc-parties"><div><h3>EMPLOYEE DETAILS</h3><p><strong>{emp.name}</strong></p><p>Employee ID: {p.employeeId}</p><p>Category: {emp.type}</p><p>Salary Structure: <strong>{salaryTypeLabel}</strong></p></div><div><h3>PAYMENT SUMMARY</h3><p>Gross work salary: <strong>{money(p.gross)}</strong></p><p>Opening advance balance: {money(p.openingAdvance)}</p><p>Advance during period: {money(p.advanceDuring)}</p><p>Pending advance before recovery: {money(p.pendingAdvance)}</p></div></div><div className="salary-breakup"><table className="doc-table"><thead><tr><th>EARNINGS TYPE</th><th>CALCULATION DETAIL</th><th>AMOUNT</th></tr></thead><tbody><tr><td>{salaryTypeLabel} ({p.from} to {p.to})</td><td>{st==='Fixed Monthly'?`Base Monthly Pay (${money(emp.monthlySalary||fixedMonthlySalary)})`:st==='Daily Wage'?`Daily Rate (${money(emp.dailyRate||dailyWageRate)}/day × ${daysWorked} Days)`:`${daysWorked} Days • ${p.pieces} pcs`}</td><td>{money(st==='Fixed Monthly'?(emp.monthlySalary||fixedMonthlySalary):p.gross)}</td></tr>{st==='Fixed Monthly'&&lDeduct>0&&<tr><td>Less: Leave Deduction</td><td>{lDays} Days absent ({p.leaveDeductionMode==='Auto'?`Auto: ${money(emp.monthlySalary||fixedMonthlySalary)}/30 per day`:'Manual deduction'})</td><td>- {money(lDeduct)}</td></tr>}<tr className="salary-breakup-total"><td colSpan={2}>Total Gross Earnings</td><td>{money(p.gross)}</td></tr></tbody></table><table className="doc-table"><thead><tr><th>DEDUCTIONS</th><th>AMOUNT</th></tr></thead><tbody><tr><td>Advance recovered</td><td>{money(p.recover)}</td></tr><tr className="salary-breakup-total"><td>Total Deductions</td><td>{money(p.recover)}</td></tr></tbody></table></div><table className="doc-table"><tbody><tr><td>Round Off</td><td>{money(p.roundOffAdjustment??0)}</td></tr></tbody></table><div className="doc-totals salary-total"><div><p>Net salary paid<strong>{money(p.netPayable)}</strong></p></div><div><p>Closing advance balance<strong>{money(p.closingAdvance)}</strong></p></div></div><div className="doc-footer salary-footer"><div><h3>Authorised Signatory</h3><span>{company.name||'Garment Production ERP'}</span></div><div><h3>Employee Signature</h3></div></div><div className="doc-top-note"><p>{p.remarks||`${salaryTypeLabel} salary generated for pay period.`}</p></div><SalaryPrintFooter/></div>;

  };

  

  const salaryPreviewPayment=salaryHistory.find(payment=>payment.employeeId===employeeId&&payment.from===from&&payment.to===to&&payment.netPayable===netPayable&&payment.recover===safeRecover);

  const salaryDoc=slipDoc({id:'CURRENT',paidDate:new Date().toISOString().slice(0,10),employeeId,from,to,recover:safeRecover,mode,remarks:'',gross:totalWork,openingAdvance,advanceDuring,pendingAdvance,roundOffAdjustment,netPayable,closingAdvance,pieces:totalProduction,workedDays:workedDaysCount,salaryType,leaveDays,leaveDeductionMode,leaveDeductionAmount},nextSalId);

  // Build daily production breakdown: for each attendance-present day, sum workRows for that day + per-work-type breakdown

  const dailyProductionBreakdown = useMemo(() => {

    // Get all unique dates from attendance (Present or Half Day) sorted

    const attendanceDays = periodAttendance

      .filter(a => a.status === 'Present' || a.status === 'Half Day')

      .map(a => a.date)

      .sort();

    // If no attendance entries, fall back to unique dates from work entries

    const workDates = [...new Set(workRows.map(w => w.date))].sort();

    const days = attendanceDays.length > 0 ? attendanceDays : workDates;

    return days.map(date => {

      const dayRows = workRows.filter(w => w.date === date);

      const dayQty = dayRows.reduce((a, b) => a + b.quantity, 0);

      const dayAmount = dayRows.reduce((a, b) => a + b.amount, 0);

      // Format DD-MM-YYYY

      const parts = date.split('-');

      const displayDate = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : date;

      // Per-work-type breakdown labels: "103-20 pcs, 101-60 pcs"

      const typeBreakdown = dayRows.map(w => `${workTypeCode(w.workType)}-${w.quantity} pcs`);

      return { date, displayDate, qty: dayQty, amount: dayAmount, typeBreakdown };

    }).filter(day => day.qty > 0);

  }, [periodAttendance, workRows]);



  const workBreakdownDoc = (

    <div className="tax-doc salary-doc">

      <SalaryPrintHeader company={company}/>

      <h1 style={{textAlign:'center',fontSize:'1.1em',fontWeight:800,letterSpacing:1,margin:'8px 0 12px',textTransform:'uppercase'}}>WORK BREAKDOWN &amp; SALARY SLIP</h1>



      {/* Header meta row: Slip No | Pay Period | Worked Days | Total Pieces */}

      <table style={{width:'100%',borderCollapse:'collapse',marginBottom:10,border:'1.5px solid #222'}}>

        <tbody>

          <tr>

            <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'20%'}}>

              <div style={{fontSize:11,color:'#555',fontWeight:600}}>Slip No</div>

              <div style={{fontWeight:700,fontSize:13}}>{nextSalId}</div>

            </td>

            <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'35%'}}>

              <div style={{fontSize:11,color:'#555',fontWeight:600}}>Pay Period</div>

              <div style={{fontWeight:700,fontSize:13}}>{(() => {

                const fmt = (d: string) => { const p = d.split('-'); return p.length===3?`${p[2]}-${p[1]}-${p[0]}`:d; };

                return `${fmt(from)} to ${fmt(to)}`;

              })()}</div>

            </td>

            <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'22%'}}>

              <div style={{fontSize:11,color:'#555',fontWeight:600}}>Worked Days</div>

              <div style={{fontWeight:700,fontSize:13}}>{workedDaysCount} Days</div>

            </td>

            <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'23%'}}>

              <div style={{fontSize:11,color:'#555',fontWeight:600}}>Total Pieces</div>

              <div style={{fontWeight:700,fontSize:13}}>{totalProduction} pcs</div>

            </td>

          </tr>

        </tbody>

      </table>



      {/* Employee Details | Payment Summary */}

      <table style={{width:'100%',borderCollapse:'collapse',marginBottom:10,border:'1.5px solid #222'}}>

        <thead>

          <tr>

            <th style={{border:'1px solid #bbb',padding:'6px 12px',background:'#dbeafe',textAlign:'left',fontSize:12,fontWeight:700,width:'50%'}}>EMPLOYEE DETAILS</th>

            <th style={{border:'1px solid #bbb',padding:'6px 12px',background:'#dbeafe',textAlign:'left',fontSize:12,fontWeight:700,width:'50%'}}>PAYMENT SUMMARY</th>

          </tr>

        </thead>

        <tbody>

          <tr>

            <td style={{border:'1px solid #bbb',padding:'10px 12px',verticalAlign:'top',fontSize:13}}>

              <div style={{fontWeight:700,marginBottom:4}}>{employee.name}</div>

              <div>Employee ID: {employee.id}</div>

              <div>Category / Role: {employee.type}</div>

              <div>Mobile: {employee.mobile}</div>

            </td>

            <td style={{border:'1px solid #bbb',padding:'10px 12px',verticalAlign:'top',fontSize:13}}>

              <div>Gross work earnings: <strong style={{color:'#1e3a8a'}}>{money(totalWork)}</strong></div>

              <div>Advance recovered: <strong>{money(safeRecover)}</strong></div>

              <div>Round Off: <strong>{money(roundOffAdjustment)}</strong></div>

              <div>Net payable: <strong style={{color:'#15803d',fontSize:14}}>{money(netPayable)}</strong></div>

              <div>Closing advance balance: <strong>{money(closingAdvance)}</strong></div>

            </td>

          </tr>

        </tbody>

      </table>



      {/* Work Operations Summary Table - grouped by work type */}

      <table style={{width:'100%',borderCollapse:'collapse',marginBottom:0,border:'1.5px solid #222'}}>

        <thead>

          <tr>

            <th style={{border:'1px solid #bbb',padding:'7px 10px',background:'#dbeafe',textAlign:'center',width:'8%',fontSize:12}}>SL</th>

            <th style={{border:'1px solid #bbb',padding:'7px 12px',background:'#dbeafe',textAlign:'left',fontSize:12}}>WORK OPERATION / STITCH TYPE</th>

            <th style={{border:'1px solid #bbb',padding:'7px 12px',background:'#dbeafe',textAlign:'center',width:'18%',fontSize:12}}>QTY (PCS)</th>

            <th style={{border:'1px solid #bbb',padding:'7px 12px',background:'#dbeafe',textAlign:'right',width:'18%',fontSize:12}}>AMOUNT</th>

          </tr>

        </thead>

        <tbody>

          {summary.map((row, i) => (

            <tr key={i}>

              <td style={{border:'1px solid #e2e8f0',padding:'7px 10px',textAlign:'center',fontSize:13}}>{i + 1}</td>

              <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',fontWeight:600,fontSize:13}}>{row.name}</td>

              <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'center',fontSize:13}}>{row.qty} pcs</td>

              <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'right',fontSize:13}}>Rs. {row.amount}</td>

            </tr>

          ))}

          {!summary.length && (

            <tr><td colSpan={4} style={{border:'1px solid #e2e8f0',padding:'12px',textAlign:'center',color:'#64748b'}}>No work entries found for this period.</td></tr>

          )}

          <tr style={{background:'#f0fdf4'}}>

            <td colSpan={2} style={{border:'1px solid #bbb',padding:'8px 12px',textAlign:'right',fontWeight:700,fontSize:13}}>Total Work Operations:</td>

            <td style={{border:'1px solid #bbb',padding:'8px 12px',textAlign:'center',fontWeight:700,fontSize:13}}>{totalProduction} pcs</td>

            <td style={{border:'1px solid #bbb',padding:'8px 12px',textAlign:'right',fontWeight:700,fontSize:13,color:'#15803d'}}>Rs. {totalWork}</td>

          </tr>

        </tbody>

      </table>



      {/* DAILY WORK ACTIVITY */}

      {dailyProductionBreakdown.length > 0 && (

        <div className="salary-daily-activity">

          <div className="salary-daily-title">

            Daily Work Activity ({workedDaysCount} {workedDaysCount === 1 ? 'Day' : 'Days'} Worked):

          </div>

          <div className="salary-daily-grid">

            {dailyProductionBreakdown.map(day => (

              <div key={day.date} className="salary-daily-card">

                <div className="salary-daily-heading">

                  <strong>{day.displayDate}</strong>

                  <strong className="salary-daily-amount">{money(day.amount)}</strong>

                </div>

                <div className="salary-daily-qty">{day.qty} pcs</div>

                {day.typeBreakdown.length > 0 && (

                  <div className="salary-daily-details">

                    {day.typeBreakdown.map((entry, index) => <span key={index}>{entry}</span>)}

                  </div>

                )}

              </div>

            ))}

          </div>

        </div>

      )}



      {/* Footer totals */}

      <table style={{width:'100%',borderCollapse:'collapse',marginTop:10,border:'1.5px solid #222'}}>

        <tbody>

          <tr>

            <td style={{border:'1px solid #bbb',padding:'10px 16px',width:'50%'}}>

              <div style={{fontSize:12,color:'#555'}}>Total gross work amount</div>

              <div style={{fontWeight:800,fontSize:16,marginTop:4}}>Rs. {totalWork}</div>

            </td>

            <td style={{border:'1px solid #bbb',padding:'10px 16px',width:'50%'}}>

              <div style={{fontSize:12,color:'#555'}}>Net salary payable</div>

              <div style={{fontWeight:800,fontSize:16,marginTop:4,color:'#15803d'}}>Rs. {netPayable}</div>

            </td>

          </tr>

        </tbody>

      </table>



      <div className="doc-footer salary-footer" style={{marginTop:10}}>

        <div><h3>Authorised Signatory</h3><span>{company.name||'Garment Production ERP'}</span></div>

        <div><h3>Employee Signature</h3></div>

      </div>

      <SalaryPrintFooter/>

    </div>

  );

  const filteredSalaryHistory = useMemo(() => {

    return salaryHistory.filter(s => (!employeeId || s.employeeId === employeeId) && typeof s.gross === 'number');

  }, [salaryHistory, employeeId]);



  const salaryHistoryRows = useMemo(() => {

    return filteredSalaryHistory.map(s => {

      const emp = employees.find(e => e.id === s.employeeId);

      const empName = emp ? emp.name : (s.employeeId || '-');

      return [

        s.id,

        empName,

        s.paidDate,

        `${s.from} to ${s.to}`,

        s.salaryType || 'Piece Rate',

        s.workedDays ? `${s.workedDays} Days` : '-',

        `${s.pieces} pcs`,

        money(s.gross),

        money(s.recover),

        money(s.netPayable),

        s.mode

      ];

    });

  }, [filteredSalaryHistory, employees]);

  

  const recordSalary=()=>{

    const record:SalaryPayment={

      id:nextSalId,

      paidDate:new Date().toISOString().slice(0,10),

      employeeId,

      from,

      to,

      recover:safeRecover,

      mode,

      remarks:leaveDeductionAmount>0?`Salary ${from} to ${to} paid (Fixed Monthly - ${money(leaveDeductionAmount)} leave deduction)`:`Salary ${from} to ${to} paid (${salaryType})`,

      gross:totalWork,

      openingAdvance,

      advanceDuring,

      pendingAdvance,

      roundOffAdjustment,

      netPayable,

      closingAdvance,

      pieces:totalProduction,

      workedDays:workedDaysCount,

      salaryType,

      leaveDays,

      leaveDeductionMode,

      leaveDeductionAmount

    };

    setSalaryHistory(current=>[record,...current]);

    setLastGeneratedSalary(record);

    setSalarySaved(true);

    window.setTimeout(()=>setSalarySaved(false),4000);

  };



  const paySalary=()=>{if(payLock.current)return;payLock.current=true;window.setTimeout(()=>{payLock.current=false},800);if(netPayable<=0)return;if(salaryHistory.some(s=>s.employeeId===employeeId&&s.from===from&&s.to===to)){setConfirmRecordAgain(true);return}recordSalary()};

  const confirmMasterDelete=async()=>{if(!deleteTarget)return;setMasterBusy(true);setMasterError('');try{const updated=await deleteSalaryPayment(deleteTarget.id,masterAuth.username,masterAuth.password);setSalaryHistory(updated);setDeleteTarget(null);setMasterAuth({username:'',password:''});setSalaryDeleted(deleteTarget.id);window.setTimeout(()=>setSalaryDeleted(''),4000)}catch(error){setMasterError(error instanceof Error?error.message:'Delete failed — only master can delete salary slips')}finally{setMasterBusy(false)}};

  const editWorkType=editForm?workTypes.find(wt=>wt.id===editForm.workTypeId)||editEntry?.workType:null;

  const editAmount=editForm&&editWorkType?Number(editForm.quantity||0)*(editEntry?.rateSnapshot??editWorkType.rate):0;

  return <section className="content wage-workspace">

    {!mastersOnly&&<div className="segmented-pill-tabs wage-main-tabs">

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='work'?'active':''}`}

        onClick={()=>setWageTab('work')}

      >

        <ClipboardList size={16}/>

        <span>WORK ENTRY</span>

      </button>

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='advance'?'active':''}`}

        onClick={()=>setWageTab('advance')}

      >

        <WalletCards size={16}/>

        <span>ADVANCE</span>

      </button>

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='salary'?'active':''}`}

        onClick={()=>setWageTab('salary')}

      >

        <Calculator size={16}/>

        <span>SALARY</span>

      </button>

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='history'?'active':''}`}

        onClick={()=>setWageTab('history')}

      >

        <ReceiptText size={16}/>

        <span>SALARY HISTORY</span>

        {salaryHistory.length > 0 && <span className="tab-pill-badge">{salaryHistory.length}</span>}

      </button>

      {allowReports&&<button

        type="button"

        className={`pill-tab-btn ${wageTab==='reports'?'active':''}`}

        onClick={()=>setWageTab('reports')}

      >

        <BarChart3 size={16}/>

        <span>REPORTS</span>

      </button>}

    </div>}

    {lastGeneratedSalary&&<div className="salary-success" style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}><span>Salary slip {lastGeneratedSalary.id} generated — {money(lastGeneratedSalary.netPayable)}.</span><SalarySmsAction payment={lastGeneratedSalary} name={employees.find(e=>e.id===lastGeneratedSalary.employeeId)?.name||lastGeneratedSalary.employeeId} phone={employees.find(e=>e.id===lastGeneratedSalary.employeeId)?.mobile} companyName={company.name}/><button type="button" className="outline" onClick={()=>setViewHistory(lastGeneratedSalary)}>View / Print Slip</button><button type="button" className="outline" onClick={()=>setLastGeneratedSalary(null)}>Close</button></div>}

    {wageTab==='work'&&<div className="inventory-line-tabs work-entry-tabs" role="tablist" aria-label="Work entry views">
      <button type="button" role="tab" aria-selected={workSubTab==='entry'} className={workSubTab==='entry'?'active':''} onClick={()=>setWorkSubTab('entry')}>Daily work entry</button>
      <button type="button" role="tab" aria-selected={workSubTab==='history'} className={workSubTab==='history'?'active':''} onClick={()=>setWorkSubTab('history')}>Daily work entry history</button>
    </div>}

    {wageTab!=='masters'&&<div className="filterbar salary-filter compact-wage-filter"><label>Employee<select value={employeeId} onChange={e=>{const id=e.target.value;setEmployeeId(id);setWorkForm(f=>({...f,employeeId:id}));}}><option value="">All Staff / Select employee</option>{activeStaff.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>{wageTab==='advance'&&<button className="primary" onClick={()=>openAdvance()}><Plus size={16}/> Advance Payment</button>}{wageTab==="salary"&&<>{salaryType==='Fixed Monthly'&&<><label>Leave / Absent Days<input type="number" min="0" style={{width:'90px'}} value={leaveDays} onChange={e=>setLeaveDays(Number(e.target.value))}/></label><label>Leave Deduction Option<select value={leaveDeductionMode} onChange={e=>setLeaveDeductionMode(e.target.value as LeaveDeductionMode)}><option value="None">No Deduction (Full Pay)</option><option value="Auto">Automatic (Sal / 30 per day)</option><option value="Manual">Manual Deduction Entry</option></select></label>{leaveDeductionMode==='Manual'&&<label>Deduct Amount (Rs.)<input type="number" min="0" style={{width:'110px'}} value={manualDeduction} onChange={e=>setManualDeduction(Number(e.target.value))}/></label>}</>}<label>Recover this month<input type="number" min="0" value={recover} onChange={e=>setRecover(Number(e.target.value))}/></label><label>Round Off (Rs.)<input type="number" min="0" step="0.01" value={roundOffAdjustment} onChange={e=>setRoundOffAdjustment(Math.max(0,Number(e.target.value)||0))}/></label><label>Payment mode<select value={mode} onChange={e=>setMode(e.target.value as "Cash"|"UPI"|"Bank")}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><div style={{ marginLeft: 'auto', display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}><button type="button" className="primary" style={{ margin: 0, whiteSpace: 'nowrap' }} onClick={()=>setShowWorkBreakdown(v=>!v)}><Calculator size={16}/> Calculate salary</button><button type="button" className={showSalaryPayment ? "primary" : "outline"} style={{ margin: 0, whiteSpace: 'nowrap' }} onClick={()=>setShowSalaryPayment(v=>!v)} title="Open / Hide Salary payment screen"><ReceiptText size={16}/> Salary payment screen</button></div></>}</div>}

    {wageTab==='work'&&workSubTab==='entry'&&
      <article className="card salary-panel daily-work-entry-panel"><div className="cardhead"><div><h2>Daily work entry</h2><p>Enter one completed work type at a time for each staff member.</p></div><ClipboardList size={18}/></div>{jobWork&&<div className="work-job-fields"><label>Job Card (optional)<select value={workJobId} onChange={e=>{setWorkJobId(e.target.value);setWorkOperationId('');setWorkLinkMessage('')}}><option value="">General work</option>{jobWork.jobs.filter(job=>jobStatus(job)!=='Completed').map(job=><option key={job.id} value={job.id}>{job.reference} · {job.party||'Common Stock'} · {job.garment} / {job.size}{job.colour?` / ${job.colour}`:''}</option>)}</select></label>{selectedWorkJob&&<label>Job operation<select value={workOperationId} onChange={e=>{const operation=availableOperations.find(row=>row.id===e.target.value);setWorkOperationId(e.target.value);const workType=activeWorkTypes.find(row=>row.id===operation?.workTypeId||row.name.toLowerCase()===operation?.name.toLowerCase());setWorkForm({...workForm,workTypeId:workType?.id||''})}}><option value="">Select operation</option>{availableOperations.map(operation=><option key={operation.id} value={operation.id}>{operation.name} — {operationAvailable(selectedWorkJob,operation.id,workForm.date)} available now / {operation.target-operationCompleted(selectedWorkJob,operation.id)} remaining</option>)}</select></label>}{selectedWorkJob&&<p className="work-job-details">{selectedWorkJob.party||'Common Stock'} · {selectedWorkJob.garment} / {selectedWorkJob.size}{selectedWorkJob.colour?` / ${selectedWorkJob.colour}`:''} · Saved work updates job progress and salary together. Enter each completion once.</p>}</div>}{workLinkMessage&&<p role="status">{workLinkMessage}</p>}<div className="advance-form"><label>Date<input type="date" value={workForm.date} onChange={e=>setWorkForm({...workForm,date:e.target.value})}/></label><label>Employee<select value={workForm.employeeId} onChange={e=>{const id=e.target.value;setWorkForm({...workForm,employeeId:id});setEmployeeId(id);}}><option value="">Select employee</option>{activeStaff.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label><label>Work code<select value={workForm.workTypeId} onChange={e=>setWorkForm({...workForm,workTypeId:e.target.value})}><option value="">Select work type</option>{activeWorkTypes.map(w=><option value={w.id} key={w.id}>{workTypeCode(w)}</option>)}</select></label><label>Work type<select value={workForm.workTypeId} onChange={e=>setWorkForm({...workForm,workTypeId:e.target.value})}><option value="">Select work type</option>{activeWorkTypes.map(w=><option value={w.id} key={w.id}>{workTypeCode(w)} - {w.name} - {money(w.rate)} / {w.unit}</option>)}</select></label><label>Quantity<input type="number" min="0" max={selectedWorkJob?operationAvailable(selectedWorkJob,workOperationId,workForm.date):undefined} value={workForm.quantity} onChange={e=>setWorkForm({...workForm,quantity:Number(e.target.value)})}/></label><label className="wide">Remarks<input value={workForm.remarks} onChange={e=>setWorkForm({...workForm,remarks:e.target.value})} placeholder="Batch, order, or notes"/></label><button className="primary" onClick={addWorkEntry}><Plus size={16}/> Add work</button></div></article>}

    {wageTab==='work'&&workSubTab==='history'&&<><article className="card jobs module-table editable-work-report"><div className="cardhead"><div><h2>Daily work entry history</h2><p>Use Actions to view, edit or delete an entry.</p></div></div><table><thead><tr><th>DATE</th><th>EMPLOYEE</th><th>WORK TYPE</th><th>QUANTITY</th><th>RATE</th><th>AMOUNT</th><th>REMARKS</th><th>ACTION</th></tr></thead><tbody>{pagedWorkRows.map(renderWorkEntryRow)}{!workRows.length&&<tr><td colSpan={8}>No work entries found for this employee and date range.</td></tr>}</tbody></table><div className="table-footer paginated-footer"><span>Showing {workRows.length?((workReportPage-1)*workReportPageSize)+1:0}-{Math.min(workReportPage*workReportPageSize,workRows.length)} of {workRows.length} work entries</span><div className="pager"><label>Rows<select value={workReportPageSize} onChange={e=>{setWorkReportPageSize(Number(e.target.value));setWorkReportPage(1)}}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={workReportPage===1} onClick={()=>setWorkReportPage(page=>Math.max(1,page-1))}>Prev</button><span>Page {workReportPage} / {workReportPageCount}</span><button className="outline" disabled={workReportPage===workReportPageCount} onClick={()=>setWorkReportPage(page=>Math.min(workReportPageCount,page+1))}>Next</button></div></div></article><article className="card jobs module-table"><div className="cardhead"><div><h2>Employee work summary</h2><p>Work-type-wise salary calculation for the selected employee and date range</p></div></div><table><thead><tr><th>WORK TYPE</th><th>TOTAL QTY</th><th>RATE</th><th>TOTAL AMOUNT</th></tr></thead><tbody>{pagedSummary.map(s=><tr key={s.name}><td><strong>{s.name}</strong></td><td>{String(s.qty)}</td><td>{s.mixed?'Mixed rates':money(s.rate)}</td><td>{money(s.amount)}</td></tr>)}{!summary.length&&<tr><td colSpan={4}>No summary found for this employee and date range.</td></tr>}</tbody></table><div className="table-footer paginated-footer"><span>Showing {summary.length?((summaryPage-1)*summaryPageSize)+1:0}-{Math.min(summaryPage*summaryPageSize,summary.length)} of {summary.length} work types</span><div className="pager"><label>Rows<select value={summaryPageSize} onChange={e=>{setSummaryPageSize(Number(e.target.value));setSummaryPage(1)}}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={summaryPage===1} onClick={()=>setSummaryPage(page=>Math.max(1,page-1))}>Prev</button><span>Page {summaryPage} / {summaryPageCount}</span><button className="outline" disabled={summaryPage===summaryPageCount} onClick={()=>setSummaryPage(page=>Math.min(summaryPageCount,page+1))}>Next</button></div></div></article></>}

    {confirmAdvanceDelete&&createPortal(<div className="stock-modal-overlay advance-modal-overlay" onClick={()=>setConfirmAdvanceDelete(null)}><article className="card advance-entry-modal advance-delete-confirm" role="alertdialog" aria-modal="true" aria-label="Confirm advance deletion" onClick={event=>event.stopPropagation()}><h2>Delete advance?</h2><p>Delete {confirmAdvanceDelete.id} for {money(confirmAdvanceDelete.amount)}?</p><button className="outline" onClick={()=>setConfirmAdvanceDelete(null)}>Cancel</button><button className="primary" onClick={()=>{if(advanceUsed(confirmAdvanceDelete)){setAdvanceNotice('This advance is already used in a recorded salary and cannot be deleted.');}else{setAdvances(current=>current.filter(row=>row.id!==confirmAdvanceDelete.id));setAdvanceNotice('Advance deleted.');}setConfirmAdvanceDelete(null);}}>Delete</button></article></div>,document.body)}

    {wageTab==='advance'&&<section className="advance-history-view"><p role="status">{advanceNotice}</p><Table paged sortable title="Advance payment history" copy="Employee advances in the selected date range" headers={['ADVANCE','DATE','EMPLOYEE','AMOUNT','MODE','REMARKS']} rows={advances.filter(entry=>(!employeeId||entry.employeeId===employeeId)&&inRange(entry.date,from,to)).map(entry=>[entry.id,entry.date,employees.find(employee=>employee.id===entry.employeeId)?.name||entry.employeeId,money(entry.amount),entry.mode,entry.remarks||'-'])} actions={cells=>{const entry=advances.find(row=>row.id===cells[0]);return entry?<div className="advance-actions"><button className="outline" aria-expanded={advanceAction===entry.id} onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();setAdvanceMenuPos({top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-135)),left:Math.max(8,Math.min(rect.right-140,window.innerWidth-148))});setAdvanceAction(advanceAction===entry.id?null:entry.id);}}>Actions ▾</button>{advanceAction===entry.id&&createPortal(<div className="advance-menu-backdrop" onClick={()=>setAdvanceAction(null)}><div className="advance-action-menu" style={{position:'fixed',top:advanceMenuPos.top,left:advanceMenuPos.left,right:'auto'}} onClick={event=>event.stopPropagation()}><button onClick={()=>openAdvance(entry,true)}>View</button><button onClick={()=>{if(advanceUsed(entry)){setAdvanceAction(null);setAdvanceNotice('This advance is already used in a recorded salary and cannot be edited.');}else openAdvance(entry);}}>Edit</button><button onClick={()=>deleteAdvance(entry)}>Delete</button></div></div>,document.body)}</div>:null;}}/>{advanceModal&&createPortal(<div className="stock-modal-overlay advance-modal-overlay" onClick={()=>setAdvanceModal(null)}><article className="card salary-panel advance-entry-modal" role="dialog" aria-modal="true" aria-label="Advance payment" onClick={event=>event.stopPropagation()}><div className="cardhead"><div><h2>Advance payment</h2><p>Add employee advance here. It is not deducted until recovery is entered in salary.</p></div><WalletCards size={18}/></div><p role="status">{advanceNotice}</p><fieldset className="advance-form" disabled={advanceModal==='view'}><label>Date<input type="date" value={advanceForm.date} onChange={e=>setAdvanceForm({...advanceForm,date:e.target.value})}/></label><label>Employee<select value={advanceForm.employeeId} onChange={e=>setAdvanceForm({...advanceForm,employeeId:e.target.value})}><option value="">Select employee</option>{activeStaff.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label><label>Advance amount<input type="number" min="0" value={advanceForm.amount} onChange={e=>setAdvanceForm({...advanceForm,amount:Number(e.target.value)})}/></label><label>Payment mode<select value={advanceForm.mode} onChange={e=>setAdvanceForm({...advanceForm,mode:e.target.value as 'Cash'|'UPI'|'Bank'})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><label className="wide">Remarks<input value={advanceForm.remarks} onChange={e=>setAdvanceForm({...advanceForm,remarks:e.target.value})} placeholder="Optional"/></label></fieldset>{advanceModal!=='view'&&<button className="primary" onClick={addAdvance}><Save size={16}/> {advanceModal==='edit'?'Save changes':'Add advance'}</button>}<button className="outline" onClick={()=>setAdvanceModal(null)}>Close</button></article></div>,document.body)}</section>}

    {wageTab==='salary'&&<>

      {salaryType==='Fixed Monthly'&&(

        <div style={{background:'#f0fdf4',color:'#166534',padding:'12px 16px',borderRadius:'8px',marginBottom:'16px',fontSize:'0.92rem',display:'flex',alignItems:'center',justifyContent:'space-between',border:'1px solid #bbf7d0',flexWrap:'wrap',gap:'8px'}}>

          <div style={{display:'flex',alignItems:'center',gap:'8px'}}>

            <Calculator size={18}/>

            <span>

              <strong>Fixed Monthly Salary ({money(fixedMonthlySalary)}/mo):</strong>{' '}

              {leaveDeductionMode==='Auto'

                ?`Auto-detected ${leaveDays} days absent from Attendance. Deducting ${money(autoLeaveDeduction)} (${leaveDays} days × ${money(Math.round(fixedMonthlySalary/30))}/day).`

                :leaveDeductionMode==='Manual'

                  ?`Manual Deduction: Deducting ${money(manualDeduction)} for ${leaveDays} days absent.`

                  :`Paying Full Salary (${money(fixedMonthlySalary)}) with 0 leave deduction.`}

            </span>

          </div>

          <span style={{fontWeight:600,background:'#ffffff',padding:'4px 12px',borderRadius:'6px',border:'1px solid #bbf7d0',color:'#15803d'}}>

            Work Amount: {money(totalWork)}

          </span>

        </div>

      )}

      <Stats className="salary-tab-metrics" values={[[ 'Total Work Amount',money(totalWork),salaryType==='Fixed Monthly'?(leaveDeductionAmount>0?`${money(fixedMonthlySalary)} base - ${money(leaveDeductionAmount)} leave`:`${money(fixedMonthlySalary)} monthly base`):`${workRows.length} daily entries`],[ 'Pending Advance',money(pendingAdvance),`${money(openingAdvance)} opening + ${money(advanceDuring)}`],[ 'Net Salary Payable',money(netPayable),`${money(safeRecover)} recovery + ${money(roundOffAdjustment)} round off`],[ 'Closing Advance',money(closingAdvance),'after manual recovery' ]]}/>

      {recover!==safeRecover&&<div className="salary-warning"><AlertTriangle size={16}/> Recover amount is limited to the lower of total work amount and pending advance: {money(maxRecover)}.</div>}

      {salarySaved&&<div className="salary-success"><CheckCircle2 size={16}/> Salary for {employee.name} recorded for {from} to {to}. {money(netPayable)} paid & slip added to Salary History.</div>}

      {showWorkBreakdown&&<div className="salary-breakdown">

        <article className="card jobs module-table"><div className="cardhead"><div><h2>Salary work breakdown</h2><p>{employee.name} • {from} to {to} • {workRows.length} daily entries</p></div><div className="salary-panel-actions"><label className="print-option"><input type="checkbox" checked={breakdownShowRate} onChange={e=>setBreakdownShowRate(e.target.checked)}/> Rate</label><button className="print-btn no-print" onClick={()=>setShowWorkBreakdownPrint(true)}><Printer size={16}/> Print breakdown</button></div></div><table><thead><tr><th>DATE</th><th>WORK TYPE</th><th>QUANTITY</th><th>RATE</th><th>AMOUNT</th></tr></thead><tbody>{pagedBreakdownRows.map(w=><tr key={`${w.id}-${w.date}`}><td>{w.date}</td><td><strong>{workTypeCode(w.workType)} - {w.workType.name}</strong></td><td>{w.quantity}</td><td>{money(w.workType.rate)}</td><td><strong>{money(w.amount)}</strong></td></tr>)}{!workRows.length&&<tr><td colSpan={5}>No work entries found for this employee and period.</td></tr>}{workRows.length&&<tr className="total-row"><td colSpan={4}><strong>Total work amount</strong></td><td><strong>{money(totalWork)}</strong></td></tr>}</tbody></table><div className="table-footer paginated-footer"><span>Showing {workRows.length?((safeBreakdownPage-1)*breakdownPageSize)+1:0}-{Math.min(safeBreakdownPage*breakdownPageSize,workRows.length)} of {workRows.length} work entries</span><div className="pager"><label>Rows<select value={breakdownPageSize} onChange={e=>{setBreakdownPageSize(Number(e.target.value));setBreakdownPage(1)}}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={safeBreakdownPage===1} onClick={()=>setBreakdownPage(p=>Math.max(1,p-1))}>Prev</button><span>Page {safeBreakdownPage} / {breakdownPageCount}</span><button className="outline" disabled={safeBreakdownPage===breakdownPageCount} onClick={()=>setBreakdownPage(p=>Math.min(breakdownPageCount,p+1))}>Next</button></div></div></article>

      </div>}

      {showSalaryPayment && (

        <div className="salary-grid">

          <article className="card salary-panel print-surface"><div className="cardhead"><div><h2>Salary payment screen</h2><p>Owner controls advance recovery before payment.</p></div><div className="salary-panel-actions"><button className="print-btn no-print" onClick={paySalary}><ReceiptText size={16}/> Pay & record</button><button className="print-btn no-print" onClick={()=>setShowSalaryPrint(true)}><Printer size={16}/> Print slip</button></div></div>{salaryDoc}</article>

        </div>

      )}</>}

    {wageTab==='history'&&<>{salaryDeleted&&<div className="salary-success"><CheckCircle2 size={16}/> Salary slip {salaryDeleted} deleted from Salary History.</div>}<Stats values={[[ 'Payments',String(salaryHistoryRows.length),employeeId ? 'for selected employee' : 'all employees'],[ 'Total Gross',money(filteredSalaryHistory.reduce((a,b)=>a+(b.gross||0),0)),'total work amount'],[ 'Total Net Paid',money(filteredSalaryHistory.reduce((a,b)=>a+(b.netPayable||0),0)),'after recovery'],[ 'Last Paid',filteredSalaryHistory[0]?.paidDate||'-','most recent' ]]}/><Table paged={true} title="Salary history" copy="Each payment snapshots its slip values and can be reprinted" headers={['SAL ID','EMPLOYEE','PAID DATE','PERIOD','SALARY TYPE','WORK DAYS','PIECES','GROSS','RECOVERED','NET PAYABLE','MODE']} rows={salaryHistoryRows} actions={r=>{const pay=salaryHistory.find(x=>x.id===r[0]);return pay?<div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();const pos={top:rect.bottom+4,left:Math.max(8,rect.right-160)};setHistoryDropdownPos(openHistoryAction===pay.id?null:pos);setOpenHistoryAction(openHistoryAction===pay.id?null:pay.id)}}>Actions <span className="dropdown-arrow"/></button>{openHistoryAction===pay.id&&historyDropdownPos&&<div className="dropdown-menu" style={{top:historyDropdownPos.top,left:historyDropdownPos.left}}><button type="button" className="dropdown-item" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);setViewHistory(pay)}}><Printer size={14}/> Print Slip</button><button type="button" className="dropdown-item danger" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);setDeleteTarget(pay);setMasterAuth({username:'',password:''});setMasterError('')}}><Trash2 size={14}/> Delete</button></div>}</div>:null}}/></>}

    {wageTab==='masters'&&<>

      <div className="segmented-pill-tabs wage-master-subtabs">

        <button type="button" className={masterSubTab==='garment-types'?'active':''} onClick={()=>setMasterSubTab('garment-types')}><Tag size={16}/><span>Garment Types</span></button>

        <button

          type="button"

          className={`${masterSubTab==='work-type'?'active':''}`}

          onClick={()=>setMasterSubTab('work-type')}

        >

          <Settings size={16}/>

          <span>Work Types</span>

          

        </button>

        <button

          type="button"

          className={`${masterSubTab==='rate-history'?'active':''}`}

          onClick={()=>setMasterSubTab('rate-history')}

        >

          <ReceiptText size={16}/>

          <span>Rate History</span>

          

        </button>

        <button

          type="button"

          className={`${masterSubTab==='garment-price'?'active':''}`}

          onClick={()=>setMasterSubTab('garment-price')}

        >

          <Tag size={16}/>

          <span>Garment Prices</span>

          

        </button>

        <button type="button" className={masterSubTab==='fabric-consumption'?'active':''} onClick={()=>setMasterSubTab('fabric-consumption')}><Tag size={16}/><span>Fabric Usage</span></button>
        <button type="button" className={masterSubTab==='bom'?'active':''} onClick={()=>setMasterSubTab('bom')}><span>Material BOM</span></button>
      </div>



      <div className="wage-masters-body">
      {masterSubTab==='bom'&&<BomMaster/>}
      {masterSubTab==='fabric-consumption'&&<FabricConsumptionMaster/>}

      {masterSubTab==='garment-types'&&<GarmentTypesMaster/>}

      {masterSubTab==='work-type'&&(<>

        <article className="card salary-panel module-table work-type-master-panel">

          <div className="filterbar work-type-list-filter">
            <label>Search work type<input list="work-type-search-options" placeholder="Type or select work type" autoComplete="off" value={workTypeSearch} onChange={event=>{setWorkTypeSearch(event.target.value);setWorkTypePage(1)}}/><datalist id="work-type-search-options">{workTypes.filter(row=>!workTypeStatus||row.status===workTypeStatus).map(row=><option key={row.id} value={row.name}>{workTypeCode(row)} · {row.unit}</option>)}</datalist></label>
            <label>Status<select value={workTypeStatus} onChange={event=>{setWorkTypeStatus(event.target.value);setWorkTypePage(1)}}><option value="">All statuses</option><option>Active</option><option>Inactive</option></select></label>
            <button type="button" className="outline" onClick={()=>{setWorkTypeSearch('');setWorkTypeStatus('');setWorkTypePage(1)}}>Clear Filters</button>
            <button type="button" className="primary work-type-add-shortcut" onClick={()=>{setNewWorkTypes([emptyWorkType()]);setWorkTypeAddError('');setShowAddWorkType(true)}}><Plus size={18}/> Add Work Type</button>
          </div>

          <div className="master-editor">

            <div className="master-row master-head">

              <span>Work type</span>

              <span>Code</span>

              <span>Rate</span>

              <span>Unit</span>

              <span>Status</span>

              <span>Actions</span>

            </div>

            {pagedWorkTypes.map(renderWorkTypeRow)}
            {!pagedWorkTypes.length&&<p className="work-type-empty">No work types match your filters.</p>}


          </div>

          <div className="table-footer paginated-footer" style={{marginTop:'14px'}}>

            <div style={{display:'flex',alignItems:'center',gap:'8px'}}>

              <span>Rows per page:</span>

              <select

                value={workTypePageSize}

                onChange={e=>{

                  setWorkTypePageSize(Number(e.target.value));

                  setWorkTypePage(1);

                }}

                style={{padding:'4px 8px',borderRadius:'4px',border:'1px solid #dfe5e2'}}

              >

                <option value={5}>5</option>

                <option value={10}>10</option>

                <option value={20}>20</option>

                <option value={50}>50</option>

              </select>

              <span>

                Showing {filteredWorkTypes.length===0?0:(safeWorkTypePage-1)*workTypePageSize+1} - {Math.min(safeWorkTypePage*workTypePageSize,filteredWorkTypes.length)} of {filteredWorkTypes.length} work types

              </span>

            </div>

            <div className="pager" style={{display:'flex',alignItems:'center',gap:'6px'}}>

              <button

                className="outline"

                disabled={safeWorkTypePage<=1}

                onClick={()=>setWorkTypePage(p=>Math.max(1,p-1))}

              >

                Prev

              </button>

              <span style={{fontSize:'12px',fontWeight:600,padding:'0 6px'}}>

                Page {safeWorkTypePage} / {workTypePageCount}

              </span>

              <button

                className="outline"

                disabled={safeWorkTypePage>=workTypePageCount}

                onClick={()=>setWorkTypePage(p=>Math.min(workTypePageCount,p+1))}

              >

                Next

              </button>

            </div>

          </div>

        </article>
        {showAddWorkType&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setShowAddWorkType(false)}><section className="card measurement-form bom-template-modal work-type-batch-modal" role="dialog" aria-modal="true" aria-labelledby="add-work-type-title" onClick={event=>event.stopPropagation()}><div className="form-title"><h3 id="add-work-type-title">Add Work Type</h3><button type="button" className="bom-modal-close" aria-label="Close work type form" onClick={()=>setShowAddWorkType(false)}><X size={20}/></button></div>
          <form className="garment-type-popup-form" onSubmit={event=>{event.preventDefault();addWorkType()}}><div className="work-type-batch-body">
          {newWorkTypes.map((row,index)=><div className="work-type-batch-row" key={row.key}>
            <label>Work type<input autoFocus={index===0} required maxLength={100} placeholder="Collar stitching" value={row.name} onChange={event=>updateNewWorkType(row.key,{name:event.target.value})}/></label>
            <label>Code<input placeholder="Auto" value={row.code} onChange={event=>updateNewWorkType(row.key,{code:event.target.value})}/></label>
            <label>Rate<input type="number" required min="0" step="any" value={row.rate} onChange={event=>updateNewWorkType(row.key,{rate:Number(event.target.value)})}/></label>
            <label>Unit<input required placeholder="piece" value={row.unit} onChange={event=>updateNewWorkType(row.key,{unit:event.target.value})}/></label>
            <label>Status<select value={row.status} onChange={event=>updateNewWorkType(row.key,{status:event.target.value as 'Active'|'Inactive'})}><option>Active</option><option>Inactive</option></select></label>
            <button type="button" className="work-type-remove-row" aria-label={`Remove row ${index+1}`} disabled={newWorkTypes.length===1} onClick={()=>setNewWorkTypes(rows=>rows.filter(item=>item.key!==row.key))}><Trash2 size={16}/></button>
          </div>)}
          <button type="button" className="outline work-type-add-row" onClick={()=>setNewWorkTypes(rows=>[...rows,emptyWorkType()])}><Plus size={16}/> Add Row</button>
          {workTypeAddError&&<p role="alert" className="stock-form-error">{workTypeAddError}</p>}
          </div><div className="form-actions"><button type="button" className="outline" onClick={()=>setShowAddWorkType(false)}>Cancel</button><button type="submit" className="primary"><Save size={16}/> {newWorkTypes.length===1?'Save Work Type':`Save ${newWorkTypes.length} Work Types`}</button></div></form>
        </section></div>,document.body)}
        </>

      )}



      {masterSubTab==='rate-history'&&(

        <Table

          paged={true}

          title="Work type rate history"

          copy="Rate, unit, status and code changes kept across sessions"

          headers={['DATE / TIME','WORK TYPE','CHANGE','OLD RATE','NEW RATE','STATUS']}

          rows={workTypeHistory.length?workTypeHistory:[[ '-','No changes yet','Update a work type to capture history','-','-','-' ]]}

        />

      )}



      {masterSubTab==='garment-price'&&(
        <article className="card salary-panel module-table garment-price-panel">
          {garmentPriceSuccess && (
            <div className="salary-success" style={{margin:'0 0 12px 0'}}>
              <CheckCircle2 size={16}/> {garmentPriceSuccess}
            </div>
          )}

          {/* First Row: Filters */}
          <div className="garment-price-filter-bar">
            <div className="garment-price-search">
              <Search size={14} color="#28578e"/>
              <input
                type="text"
                placeholder="Search garment, size, quality..."
                value={garmentPriceSearch}
                onChange={e=>{setGarmentPriceSearch(e.target.value);setGarmentPricePage(1);}}
              />
            </div>
            <label className="price-filter">
              Garment
              <select
                value={garmentPriceFilterGarment}
                onChange={e=>{setGarmentPriceFilterGarment(e.target.value);setGarmentPricePage(1);}}
              >
                <option value="All">All Garments</option>
                {Array.from(new Set(garmentPrices.map(p=>p.garmentType))).sort().map(g=><option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label className="price-filter">
              Quality
              <select
                value={garmentPriceFilterQuality}
                onChange={e=>{setGarmentPriceFilterQuality(e.target.value);setGarmentPricePage(1);}}
              >
                <option value="All">All Qualities</option>
                {Array.from(new Set(garmentPrices.map(p=>p.quality))).sort().map(q=><option key={q} value={q}>{q}</option>)}
              </select>
            </label>
            <label className="price-filter">
              Gender
              <select value={priceGender} onChange={e=>{setPriceGender(e.target.value);setGarmentPricePage(1);}}>
                <option value="All">All Genders</option>
                <option>Boys</option>
                <option>Girls</option>
                <option>Common</option>
              </select>
            </label>
            <label className="price-filter">
              Size
              <select value={priceSize} onChange={e=>{setPriceSize(e.target.value);setGarmentPricePage(1);}}>
                <option value="All">All Sizes</option>
                {Array.from(new Set(garmentPrices.filter(p=>garmentPriceFilterGarment==='All'||p.garmentType===garmentPriceFilterGarment).map(p=>p.size))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(size=><option key={size}>{size}</option>)}
              </select>
            </label>
            {(garmentPriceSearch || garmentPriceFilterGarment!=='All' || garmentPriceFilterQuality!=='All'||priceGender!=='All'||priceSize!=='All') && (
              <button
                type="button"
                className="outline mini-action"
                onClick={()=>{setPriceGender('All');setPriceSize('All');setGarmentPriceSearch('');setGarmentPriceFilterGarment('All');setGarmentPriceFilterQuality('All');setGarmentPricePage(1);}}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="outline mini-action garment-price-presets-btn"
              onClick={()=>{
                if(window.confirm('Reset/Load standard default garment prices? This will merge standard rates for Shirts, Pants, Skirts, etc.')){
                  const existingMap = new Map(garmentPrices.map(p => [`${p.garmentType.toLowerCase()}__${p.size.toLowerCase()}__${p.quality.toLowerCase()}`, p]));
                  const merged = [...garmentPrices];
                  defaultGarmentPrices.forEach(def => {
                    const key = `${def.garmentType.toLowerCase()}__${def.size.toLowerCase()}__${def.quality.toLowerCase()}`;
                    if(!existingMap.has(key)){
                      merged.push(def);
                    }
                  });
                  setGarmentPrices(merged);
                  setGarmentPriceSuccess('Loaded standard garment price presets.');
                  setTimeout(()=>setGarmentPriceSuccess(''),3500);
                }
              }}
            >
              <RotateCcw size={13}/> Load Presets
            </button>
          </div>

          {/* Summary Boxes */}
          <div className="garment-price-summary-grid">
            <div className="garment-price-stat is-total">
              <span>TOTAL RATES</span>
              <strong>{garmentPrices.length}</strong>
            </div>
            <div className="garment-price-stat is-types">
              <span>GARMENT TYPES</span>
              <strong>{new Set(garmentPrices.map(p => p.garmentType)).size}</strong>
            </div>
            <div className="garment-price-stat is-sizes">
              <span>SIZES</span>
              <strong>{new Set(garmentPrices.map(p => p.size)).size}</strong>
            </div>
            <div className="garment-price-stat is-qualities">
              <span>QUALITIES</span>
              <strong>{new Set(garmentPrices.map(p => p.quality)).size}</strong>
            </div>
          </div>



          {/* Add New Price Form Card */}

          <div style={{background:'#f0fdf4',border:'1.5px dashed #86efac',borderRadius:8,padding:'12px 14px',marginBottom:16}}>

            <strong style={{display:'block',fontSize:13,color:'#166534',marginBottom:8}}>

              + Add Garment Price Entry

            </strong>

            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(130px, 1fr))',gap:10,alignItems:'end'}}><label style={{fontSize:11,fontWeight:700,color:'#166534'}}>Gender:<select value={newGarmentPrice.gender||'Common'} onChange={e=>setNewGarmentPrice({...newGarmentPrice,gender:e.target.value})} style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12,background:'#fff'}}><option>Boys</option><option>Girls</option><option>Common</option></select></label>

              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Quality:

                <input

                  list="quality-presets"

                  placeholder="e.g. Standard"

                  value={newGarmentPrice.quality}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,quality:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

                <datalist id="quality-presets">

                  <option value="Standard"/>

                  <option value="Premium"/>

                  <option value="Super Fine"/>

                  <option value="Cotton"/>

                  <option value="Poly Cotton"/>

                  <option value="Matty"/>

                  <option value="Polyester"/>

                </datalist>

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Garment Type:

                <input

                  list="garment-presets"

                  placeholder="e.g. Shirt"

                  value={newGarmentPrice.garmentType}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,garmentType:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

                <datalist id="garment-presets">{catalog.names.map(name=><option key={name} value={name}/>)}</datalist>

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Size:

                <input

                  list="size-presets"

                  placeholder="e.g. 32"

                  value={newGarmentPrice.size}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,size:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

                <datalist id="size-presets">{(catalog.records.find(row=>row.name===newGarmentPrice.garmentType)?.sizes||[]).map(size=><option key={size} value={size}/>)}

                  <option value="20"/><option value="22"/><option value="24"/><option value="26"/>

                  <option value="28"/><option value="30"/><option value="32"/><option value="34"/>

                  <option value="36"/><option value="38"/><option value="40"/><option value="42"/>

                  <option value="S"/><option value="M"/><option value="L"/><option value="XL"/><option value="XXL"/>

                </datalist>

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Price / Rate (₹):

                <input

                  type="number"

                  min="0"

                  placeholder="280"

                  value={newGarmentPrice.price || ''}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,price:Math.max(0,parseFloat(e.target.value)||0)})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12,fontWeight:700}}

                />

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Remarks:

                <input

                  placeholder="Optional notes"

                  value={newGarmentPrice.remarks}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,remarks:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

              </label>



              <button

                type="button"

                className="primary"

                style={{height:34,padding:'0 14px',fontSize:12,whiteSpace:'nowrap',display:'flex',alignItems:'center',gap:6,justifyContent:'center'}}

                disabled={!newGarmentPrice.garmentType.trim() || !newGarmentPrice.size.trim() || newGarmentPrice.price <= 0}

                onClick={handleAddGarmentPrice}

              >

                <Plus size={15}/> Add Price

              </button>

            </div>

          </div>



          {/* Table */}

          <table style={{width:'100%'}}>

            <thead>

              <tr>

                <th>GARMENT TYPE</th>

                <th>GENDER</th><th>SIZE</th>

                <th>QUALITY</th>

                <th>PRICE / RATE (₹)</th>

                <th>REMARKS</th><th>STATUS</th>

                <th style={{width:130,textAlign:'center'}}>ACTIONS</th>

              </tr>

            </thead>

            <tbody>

              {pagedGarmentPrices.map(item => {

                const isEditing = editingPriceId === item.id;

                if(isEditing && editGarmentPriceDraft){

                  return (

                    <tr key={item.id} style={{background:'#eff6ff'}}>

                      <td>

                        <input

                          value={editGarmentPriceDraft.garmentType}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,garmentType:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:'100%'}}

                        />

                      </td>

                      <td><select value={editGarmentPriceDraft.gender||'Common'} onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,gender:e.target.value})}><option>Boys</option><option>Girls</option><option>Common</option></select></td>

                      <td>

                        <input

                          value={editGarmentPriceDraft.size}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,size:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:70}}

                        />

                      </td>

                      <td>

                        <input

                          value={editGarmentPriceDraft.quality}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,quality:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:'100%'}}

                        />

                      </td>

                      <td>

                        <input

                          type="number"

                          min="0"

                          value={editGarmentPriceDraft.price}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,price:Math.max(0,parseFloat(e.target.value)||0)})}

                          style={{padding:'4px 6px',fontSize:12,fontWeight:700,width:90}}

                        />

                      </td>

                      <td>

                        <input

                          value={editGarmentPriceDraft.remarks || ''}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,remarks:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:'100%'}}

                        />

                      </td>

                      <td>{editGarmentPriceDraft.status||'Active'}</td><td style={{textAlign:'center'}}>

                        <div style={{display:'flex',gap:4,justifyContent:'center'}}>

                          <button

                            type="button"

                            className="save-btn"

                            style={{padding:'4px 8px',fontSize:11}}

                            onClick={handleSaveEditGarmentPrice}

                          >

                            <Save size={12}/> Save

                          </button>

                          <button

                            type="button"

                            className="outline mini-action"

                            style={{padding:'4px 8px',fontSize:11}}

                            onClick={()=>{setEditingPriceId(null);setEditGarmentPriceDraft(null);}}

                          >

                            Cancel

                          </button>

                        </div>

                      </td>

                    </tr>

                  );

                }



                return (

                  <tr key={item.id}>

                    <td><strong style={{color:'#007c68'}}>{item.garmentType}</strong></td>

                    <td>{item.gender||'Common'}</td><td><span style={{fontWeight:700,background:'#e0f2fe',color:'#0369a1',padding:'2px 8px',borderRadius:4,fontSize:12}}>{item.size}</span></td>

                    <td><span style={{fontSize:12,color:'#334155'}}>{item.quality || 'Standard'}</span></td>

                    <td><strong style={{color:'#047857',fontSize:13}}>{money(item.price)}</strong></td>

                    <td style={{fontSize:12,color:'#64748b'}}>{item.remarks || '-'}</td>

                    <td><span className={'status '+(item.status==='Inactive'?'inactive':'completed')}>{item.status||'Active'}</span></td><td style={{textAlign:'center'}} onClick={e=>e.stopPropagation()}>

                      <div className="dropdown-action-cell" style={{display:'inline-block'}}>

                        <button

                          type="button"

                          className="outline mini-action dropdown-trigger"

                          onClick={e=>{

                            e.stopPropagation();

                            const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();

                            const pos={top:rect.bottom+4,left:Math.max(8,rect.right-140)};

                            setPriceDropdownPos(openPriceAction===item.id?null:pos);

                            setOpenPriceAction(openPriceAction===item.id?null:item.id);

                          }}

                        >

                          Actions <span className="dropdown-arrow"/>

                        </button>

                        {openPriceAction===item.id&&priceDropdownPos&&(

                          <div className="dropdown-menu" style={{top:priceDropdownPos.top,left:priceDropdownPos.left}}>

                            <button

                              type="button"

                              className="dropdown-item"

                              onClick={()=>{

                                setOpenPriceAction(null);

                                setPriceDropdownPos(null);

                                setViewPrice(item);

                              }}

                            >

                              <Eye size={14}/> View

                            </button>

                            <button

                              type="button"

                              className="dropdown-item"

                              onClick={()=>{

                                setOpenPriceAction(null);

                                setPriceDropdownPos(null);

                                setEditingPriceId(item.id);

                                setEditGarmentPriceDraft({...item});

                              }}

                            >

                              <Pencil size={14}/> Edit

                            </button>

                            <button type="button" className="dropdown-item" onClick={()=>{setGarmentPrices(current=>current.map(row=>row.id===item.id?{...row,status:row.status==='Inactive'?'Active':'Inactive'}:row));setOpenPriceAction(null);setPriceDropdownPos(null);}}>{item.status==='Inactive'?'Activate':'Mark Inactive'}</button>

                            <button

                              type="button"

                              className="dropdown-item danger"

                              onClick={()=>{

                                setOpenPriceAction(null);

                                setPriceDropdownPos(null);

                                handleDeleteGarmentPrice(item);

                              }}

                            >

                              <Trash2 size={14}/> Delete

                            </button>

                          </div>

                        )}

                      </div>

                    </td>

                  </tr>

                );

              })}

              {pagedGarmentPrices.length === 0 && (

                <tr>

                  <td colSpan={8} style={{textAlign:'center',padding:'24px 12px',color:'#64748b'}}>

                    No garment prices match your search or filter. Add a new garment price above or click "Load Presets".

                  </td>

                </tr>

              )}

            </tbody>

          </table>



          {/* Pagination */}

          <div className="table-footer paginated-footer" style={{marginTop:'14px'}}>

            <div style={{display:'flex',alignItems:'center',gap:'8px'}}>

              <span>Rows per page:</span>

              <select

                value={garmentPricePageSize}

                onChange={e=>{

                  setGarmentPricePageSize(Number(e.target.value));

                  setGarmentPricePage(1);

                }}

                style={{padding:'4px 8px',borderRadius:'4px',border:'1px solid #dfe5e2'}}

              >

                <option value={5}>5</option>

                <option value={10}>10</option>

                <option value={20}>20</option>

                <option value={50}>50</option>

              </select>

              <span>

                Showing {filteredGarmentPrices.length===0?0:(safeGarmentPricePage-1)*garmentPricePageSize+1} - {Math.min(safeGarmentPricePage*garmentPricePageSize,filteredGarmentPrices.length)} of {filteredGarmentPrices.length} garment prices

              </span>

            </div>

            <div className="pager" style={{display:'flex',alignItems:'center',gap:'6px'}}>

              <button

                type="button"

                className="outline"

                disabled={safeGarmentPricePage<=1}

                onClick={()=>setGarmentPricePage(p=>Math.max(1,p-1))}

              >

                Prev

              </button>

              <span style={{fontSize:'12px',fontWeight:600,padding:'0 6px'}}>

                Page {safeGarmentPricePage} / {garmentPricePageCount}

              </span>

              <button

                type="button"

                className="outline"

                disabled={safeGarmentPricePage>=garmentPricePageCount}

                onClick={()=>setGarmentPricePage(p=>Math.min(garmentPricePageCount,p+1))}

              >

                Next

              </button>

            </div>

          </div>

        </article>

      )}
      </div>

    </>}

    {allowReports&&wageTab==='reports'&&<div className="report-grid">

      {wageReports.map((report,index)=><Table key={report.title} paged={report.paged} title={report.title} copy={report.copy} headers={report.headers} rows={report.rows} action={<button type="button" className="print-btn no-print" onClick={()=>setPrintReportIndex(index)}><Printer size={16}/> Print</button>}/>)}

    </div>}

  {deleteTarget&&<div className="salary-modal-overlay" onClick={()=>setDeleteTarget(null)}><div className="salary-modal salary-delete-modal" onClick={e=>e.stopPropagation()}><h3><Trash2 size={18}/> Delete salary slip</h3><p>Deleting slip <strong>{deleteTarget.id}</strong> for <strong>{deleteTarget.from} to {deleteTarget.to}</strong> removes it permanently. Only the <strong>master</strong> user can delete salary slips.</p><div className="simple-form"><label>Username<input autoFocus value={masterAuth.username} onChange={e=>setMasterAuth({...masterAuth,username:e.target.value})} placeholder="master"/></label><label>Password<input type="password" value={masterAuth.password} onChange={e=>setMasterAuth({...masterAuth,password:e.target.value})} onKeyDown={e=>{if(e.key==='Enter')confirmMasterDelete()}} placeholder="Password"/></label></div>{masterError&&<p className="startup-error">{masterError}</p>}<div className="salary-modal-actions"><button className="outline" onClick={()=>setDeleteTarget(null)}>Cancel</button><button className="danger-btn" disabled={masterBusy||!masterAuth.username||!masterAuth.password} onClick={confirmMasterDelete}><Trash2 size={14}/> {masterBusy?'Deleting...':'Verify & delete'}</button></div></div></div>}

  {confirmRecordAgain&&<div className="salary-modal-overlay" onClick={()=>setConfirmRecordAgain(false)}><div className="salary-modal" onClick={e=>e.stopPropagation()}><h3><AlertTriangle size={18}/> Salary already recorded</h3><p>A salary slip for <strong>{employee.name}</strong> already exists for <strong>{from} to {to}</strong>. Recording again will create a duplicate slip in Salary History.</p><div className="salary-modal-actions"><button className="outline" onClick={()=>setConfirmRecordAgain(false)}>Cancel</button><button className="danger-btn" onClick={()=>{setConfirmRecordAgain(false);recordSalary()}}>Record anyway</button></div></div></div>}

  {selectedPrintReport&&<PrintPreview onClose={()=>setPrintReportIndex(null)} doc={<div className="tax-doc wage-report-doc"><CompanyPrintHeader company={company}/><h1>{selectedPrintReport.title}</h1><div className="wage-report-meta"><span><b>Employee:</b> {employee.name}</span><span><b>Period:</b> {from} to {to}</span></div><table className="doc-table"><thead><tr>{selectedPrintReport.headers.map(header=><th key={header}>{header}</th>)}</tr></thead><tbody>{selectedPrintReport.rows.map((row,index)=><tr key={index}>{row.map((value,column)=><td key={column}>{value}</td>)}</tr>)}{!selectedPrintReport.rows.length&&<tr><td colSpan={selectedPrintReport.headers.length}>No records found</td></tr>}</tbody></table><SalaryPrintFooter/></div>}/>}

  {showSalaryPrint&&<PrintPreview doc={salaryPreviewPayment?slipDoc(salaryPreviewPayment):salaryDoc} extra={salaryPreviewPayment?<SalarySmsAction payment={salaryPreviewPayment} name={employee.name} phone={employee.mobile} companyName={company.name}/>:<small>Pay &amp; record the salary to enable Send SMS.</small>} onClose={()=>setShowSalaryPrint(false)}/>}

  {showWorkBreakdownPrint&&<PrintPreview doc={workBreakdownDoc} onClose={()=>setShowWorkBreakdownPrint(false)}/>}

  {viewHistory&&<PrintPreview extra={<SalarySmsAction payment={viewHistory} name={employees.find(e=>e.id===viewHistory.employeeId)?.name||viewHistory.employeeId} phone={employees.find(e=>e.id===viewHistory.employeeId)?.mobile} companyName={company.name}/>} doc={slipDoc(viewHistory as SalaryPayment)} onClose={()=>setViewHistory(null)}/>}

  {viewEntry&&<div className="stock-modal-overlay" onClick={()=>setViewEntry(null)}><article className="card measurement-form detail-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Work entry details</h2><p>{employee.name} • {viewEntry.date}</p></div><button className="outline" onClick={()=>setViewEntry(null)}>Close</button></div><div className="detail-grid"><div><span>Date</span><strong>{viewEntry.date}</strong></div><div><span>Employee</span><strong>{employee.name}</strong></div><div><span>Work type</span><strong>{workTypeCode(viewEntry.workType)} - {viewEntry.workType.name}</strong></div><div><span>Quantity</span><strong>{viewEntry.quantity}</strong></div><div><span>Rate</span><strong>{money(viewEntry.workType.rate)}</strong></div><div><span>Amount</span><strong>{money(viewEntry.amount)}</strong></div><div><span>Remarks</span><strong>{viewEntry.remarks||'-'}</strong></div></div><div className="form-actions"><button className="primary" onClick={()=>setViewEntry(null)}>Close</button></div></article></div>}

  {editEntry&&editForm&&<div className="stock-modal-overlay" onClick={()=>{setEditEntry(null);setEditForm(null)}}><article className="card measurement-form entry-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Edit work entry</h2><p>Update the entry for {employee.name}. Salary totals update on save.</p></div><button className="outline" onClick={()=>{setEditEntry(null);setEditForm(null)}}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={editForm.date} onChange={e=>setEditForm({...editForm,date:e.target.value})}/></label><label>Work type<select disabled={!!editEntry.jobId} value={editForm.workTypeId} onChange={e=>setEditForm({...editForm,workTypeId:e.target.value})}>{workTypes.map(wt=><option value={wt.id} key={wt.id}>{workTypeCode(wt)} - {wt.name} - {money(wt.rate)} / {wt.unit}</option>)}</select></label><label>Quantity<input type="number" min="0" value={editForm.quantity} onChange={e=>setEditForm({...editForm,quantity:Number(e.target.value)})}/></label><label>Rate<div className="readonly-field">{money(editEntry?.rateSnapshot??editWorkType?.rate??0)}</div></label><label>Amount<div className="readonly-field"><strong>{money(editAmount)}</strong></div></label><label className="wide">Remarks<input disabled={!!editEntry.jobId} value={editForm.remarks} onChange={e=>setEditForm({...editForm,remarks:e.target.value})} placeholder="Batch, order, or notes"/></label></div>{editEntry.jobId&&<label>Correction reason<input value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)}/></label>}{workLinkMessage&&<p role="alert">{workLinkMessage}</p>}<div className="form-actions"><button className="outline" onClick={()=>{setEditEntry(null);setEditForm(null)}}>Cancel</button><button className="primary" disabled={!editForm.workTypeId||editForm.quantity<=0} onClick={saveEditedEntry}><Save size={14}/> Update entry</button></div></article></div>}

  {deleteEntry&&<div className="salary-modal-overlay" onClick={()=>setDeleteEntry(null)}><div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><Trash2 size={26}/></div><h3>Delete work entry?</h3><p>This permanently removes the work entry for <strong>{employee.name}</strong> on <strong>{deleteEntry.date}</strong> — <strong>{workTypeCode(deleteEntry.workType)} - {deleteEntry.workType.name}</strong>, qty <strong>{deleteEntry.quantity}</strong>. Salary totals will update.</p>{deleteEntry.jobId&&<label>Correction reason<input value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)}/></label>}{workLinkMessage&&<p role="alert">{workLinkMessage}</p>}<div className="salary-modal-actions"><button className="outline" onClick={()=>setDeleteEntry(null)}>Cancel</button><button className="danger-btn" onClick={confirmDeleteEntry}><Trash2 size={14}/> Delete entry</button></div></div></div>}

  {viewPrice&&(

    <div className="stock-modal-overlay" onClick={()=>setViewPrice(null)}>

      <article className="card measurement-form detail-modal" onClick={e=>e.stopPropagation()}>

        <div className="form-title">

          <div>

            <h2>Garment Price Details</h2>

            <p>{viewPrice.garmentType} (Size {viewPrice.size}) • {viewPrice.id}</p>

          </div>

          <button className="outline" onClick={()=>setViewPrice(null)}>Close</button>

        </div>

        <div className="detail-grid">

          <div><span>Garment Type</span><strong>{viewPrice.garmentType}</strong></div>

          <div><span>Size</span><strong>{viewPrice.size}</strong></div>

          <div><span>Quality</span><strong>{viewPrice.quality||'Standard'}</strong></div>

          <div><span>Price / Rate</span><strong style={{color:'#047857'}}>{money(viewPrice.price)}</strong></div>

          <div><span>Remarks / Note</span><strong>{viewPrice.remarks||'-'}</strong></div>

          <div><span>Record ID</span><strong>{viewPrice.id}</strong></div>

        </div>

        <div className="form-actions">

          <button

            className="outline"

            onClick={()=>{

              const target=viewPrice;

              setViewPrice(null);

              setEditingPriceId(target.id);

              setEditGarmentPriceDraft({...target});

            }}

          >

            <Pencil size={14}/> Edit Price

          </button>

          <button className="primary" onClick={()=>setViewPrice(null)}>Close</button>

        </div>

      </article>

    </div>

  )}

  </section>

}
