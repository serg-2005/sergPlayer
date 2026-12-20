vPlayer={
	jw:{
		exis:function(){
			return window.jwplayer;
		},
		pause:function(){			jwplayer("jw").pause();				},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){			jwplayer("jw").play();			},
		seek:function(sec){			jwplayer("jw").seek(sec);		},
		rate:function(rate){			jwplayer("jw").setPlaybackRate(rate);		},
		getPosition:function(){			return jwplayer("jw").getPosition();		},
		getTotal:function(){			return jwplayer("jw").getDuration();		}		
		
	},	
	playerjs:{
		exis:function(){
			return 1;
		},
		fullscreen:function(){
			$_("playerjs").contentWindow.postMessage({"api":"fullscreen"}, "*");	
		},
		volume:function(x){
			$_("playerjs").contentWindow.postMessage({"api":"volume","set":x}, "*");	
		},
		play:function(){
			$_("jw").style.zIndex="0";
			$_("playerjs").contentWindow.postMessage({"api":"play"}, "*");	
		},
		pause:function(){				
			$_("playerjs").contentWindow.postMessage({"api":"pause"}, "*");	
		},			
		stop:function(){
			$_inner("jw","");
		},
		getPosition:function(){
			return vPlayer.cur_time||0;
		},
		getTotal:function(){
			return vPlayer.total_time||0;
		},
		message:function(event){				
			console.log(event);
			if(event.data.event=="inited"){
				$_("jw").style.zIndex="2";
				this.play();			
			}
			else if(event.data.event=="resumed"){
				paused=false;				
			}
			else if(event.data.event=="paused"){
				paused=true;				
			}
			else if(event.data.event=="ended"){
				endvideo();				
			}
			else if(event.data.event=="time"){
				vPlayer.cur_time=Math.ceil(event.data.data);
				vPlayer.total_time=Math.ceil(event.data.duration);
				if(vPlayer.cur_time>3) $_("jw").style.zIndex="0";
				else $_("jw").style.zIndex="2";
				if(vPlayer.total_time>0) getVideoPlayInfo(vPlayer.cur_time,vPlayer.total_time);
			}
			else if(typeof event.data!="undefined"){
				if(typeof event.data.duration!="undefined") vPlayer.total_time=Math.ceil(event.data.duration);
				if(typeof event.data.played!="undefined") vPlayer.cur_time=Math.ceil(event.data.played);
				if(vPlayer.cur_time>3) $_("jw").style.zIndex="0";
				else $_("jw").style.zIndex="2";
				getVideoPlayInfo(vPlayer.cur_time,vPlayer.total_time);
			}
			
		},
		seek:function(n){
			console.log("seek to "+n);
			$_("playerjs").contentWindow.postMessage({"api":"seek","set":n}, "*");	
		}
		
	},
	html5:{
		exis:function(){
			return 1;
		},
		pause:function(){			video.pause();				},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){			video.play();			},
		seek:function(sec){			video.currentTime =sec;		},
		rate:function(rate){		video.playbackRate =rate;	},
		getPosition:function(){			return video.currentTime;		},
		getTotal:function(){	return video.duration;		}		
	},	
	image:{
		exis:function(){
			return 1;
		},
		pause:function(){
			if(!is_rek) Main.popUp("_FPSlideshow_: _FPOstanovleno_", 1200);	
			paused=true;
		},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){
			
		},
		seek:function(sec){
		
		},
		getPosition:function(){
		
		},
		getTotal:function(){
			
		}		
	},			
	dune:{
		exis:function(){
			return 1;
		},
		pause:function(){
			if(stb.canPause()) stb.pause();
	        else stb.stop();	        
		},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){			 stb.resume();		},
		seek:function(sec){			stb.setPositionInSeconds(sec);		},
		getPosition:function(){			return stb.getPositionInSeconds();		},
		getTotal:function(){			return stb.getLengthInSeconds();		}		
	},		
	tizen:{
		exis:function(){
			return 1;
		},
		pause:function(){			 webapis.avplay.pause();		},
		stop:function(){ webapis.avplay.stop();		},
		play:function(){webapis.avplay.play();},
		seek:function(sec){			webapis.avplay.seekTo(sec*1000);		},
		rate:function(rate){			webapis.avplay.setSpeed(rate);		},
		getPosition:function(){			return webapis.avplay.getCurrentTime()/1000;		},
		getTotal:function(){			return webapis.avplay.getDuration()/1000;		}		
	},		
	maple:{
		exis:function(){
			return 1;
		},
		pause:function(){
			if(Player.Sef) Player.SefPlugin.Execute('Pause');
		    else  Player.plugin.Pause();
		},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){
			if (Player.Sef) {
		    	Player.SefPlugin.Execute('Resume');
		    } else {
		    	Player.plugin.Resume();
			    };
			if(playUrl.indexOf('http') == 0 && Main.longpause) {
			    setTimeout('rewindMedia(-3);', 100);
			};
		},
		seek:function(sec){
			sec-=this.getPosition();			
			if(sec<0){
				if (Player.Sef)  Player.SefPlugin.Execute('JumpBackward', -1*sec);        
				else Player.plugin.JumpBackward(-1*sec);
			}
			if(sec>0){
				if (Player.Sef)  Player.SefPlugin.Execute('JumpForward', sec);        
				else Player.plugin.JumpForward(sec);
			}
			  
		},
		getPosition:function(){			return vPlayer.cur_time;		},
		getTotal:function(){			return vPlayer.total_time;		}		
	},	
	mag:{
		exis:function(){
			return 1;
		},
		pause:function(){
			stb.Pause();	
		},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){			stb.Continue();		},
		seek:function(sec){			stb.SetPosTime(sec);		},
		getPosition:function(){			return stb.GetPosTime();		},
		getTotal:function(){
			return stb.GetMediaLen();
		}		
	},	
	media:{
		exis:function(){
			return 1;
		},
		pause:function(){
			media.play(0);		
		},
		stop:function(){
			this.pause();	
			//$_inner("jw","");
		},
		play:function(){			media.play(1);		},
		seek:function(sec){			media.seek(sec*1000);		},
		getPosition:function(){			return jwplayer("jw").getPosition();		},
		getTotal:function(){			return jwplayer("jw").getDuration();		}		
	},
	 playMedia:function(pe)
	{
		var c=this;
		c.playElement=pe;	
		rek_url="";
	
		oInset[insetActive].stopLoad();
		url=playElement["url"];
		playElement["ident"]=getIdent();
		console.log(playElement["ident"]+": "+url);
		url=streamnum(url);
	
		try{
			if(url==null||url==undefined) {
				Main.popUp("_FPPustayaSsilka_");
				stopMedia();
				return;
		}
		$_inner("epg_full","");
		if(url.indexOf("[")==0) url=arrurl(url);
		else if(url.indexOf("{")==0) {
			playElement["json_url"]=JsonParse(url);
			if(playElement["json_url"]==null){
				Main.inf("Error JSON decode stream url. Must be {\"720\":{\"url\":\"\",\"title\":\"\"}}",1800);
			}
			else autoQualStartPlay(playElement);
			return;
		}
		else if(url.indexOf("NotFound")==0){
			return;
		}
		if(url.indexOf("[")==0) url=arrurl(url);
		
		if(is_m3u8(url)) pstream=true;
		else pstream=false;
		statusbar(url, "link");
		console.log("pstream "+pstream+" openwith "+gV(c.playElement,"openwith")+" url="+url);
		console.log("pmode = "+pmode);
		if(gV(c.playElement,"openwith")=="") {
			if(url.indexOf("#playerjs")>0) {
				url=url.replace("#playerjs","");
				pmode="playerjs";
			}
			else if(platform=="tizen"){
				pmode=(pstream)?Main.GL['streamplayer']:Main.GL['player'];
			}
			else{
				if(url.indexOf("#media")>0){
					pmode="media";
					url=url.replace("#media","");
				}
				else pmode=(pstream)?Main.GL['streamplayer']:Main.GL['player'];			
			}
		}
		else pmode=gV(c.playElement,"openwith");
	
		
		var orig_url=url;
	
		console.log("url="+url);	
		
		setPosition(0);
		if(platform=="android-device"&&rek_url!="") pmode="html5";	
		c.player=(pmode=="ifrhtml5"?c.html5:c[pmode]);
		if(!c.player.exis()){
			Main.popUp(pmode+" player not loaded or not supported on your device! Change type player in Settings or restart app");
			handler="menu";
			return;
		}	
		

	
		optLangSel=0;
	
		if(is_img(url)||gV(playElement,"type")=="img") hidePlayer();
		else resetProgress();
	
		if(typeof playElement["subtitles"]=="object"){
			console.log("sub="+playElement["subtitles"]);
			subsrc=playElement["subtitles"];
		}
		else if(gV(playElement,"subtitles")!=""){
			playElement["subtitles"]=JsonParse(playElement["subtitles"]);		
			//console.log(playElement["subtitles"]);
			if(typeof playElement["subtitles"]=="object") subsrc=playElement["subtitles"];
		}
		console.log("SUBSRC");
		console.log(typeof playElement["subtitles"]);
		console.log(playElement);
		console.log(subsrc);
		
		info_mode=0;
		iptv_retry=0;
		startM=0;
		Player.oncur=0;
		console.log("curPage.XML_URL="+curPage.XML_URL+" is_vod="+is_vod(url)+" pstream="+pstream);
		
		if(gP().is_iptv>2||(!is_vod(url)&&pstream)) {
			clearTimeout(streamLifeTimer);	
			lifeN=0;
			lifeSec=-1;
			streamLifeTimer=setTimeout("streamLife();",2000);
			epg_channels=curPage.channels;
			epg_select=select;
			$_("progressBall").style.display="none";		
			getshowEpg();
		}
		else{
			epg_channels=[];
			epg_select=-5;
			$_("progressBall").style.display="block";
		}
		if(gV(playElement,"catchup")!=""||gV(playElement,"catchup_days")!=""){
			is_arc=1;
			$_("progressBall").style.display="block";
			if(gV(playElement,"catchup")=="") playElement["catchup"]="default";
			if(gV(playElement,"catchup_days")=="") playElement["catchup_days"]=3;
			if(gV(playElement,"arcCurTime")!="") {
				arc_timestamp=parseInt(playElement["arcCurTime"]);
				arc_fwd=arc_timestamp-T.timestamp;
			}
		}
		else is_arc=0;
		
		lastView2=lastView;
		lastView=select;	
		lastViewTitle2=lastViewTitle;
		lastViewTitle=playElement["title"];
		lastViewUrlOrig=url;
	
		renderPlayer(url);
		
		//$_('progressBall').className='progressBall';
	
		console.log("PlMedia="+url);
		if(plmini_on) loadDataSrc(url);
		else {
			playUrl=url;
			setTimeout("loadDataSrc(playUrl);",70);
		}
		
		triggerHide();
		videoLoad("on");
		getSaveTime();
		}
		catch(e){
			console.log(e);
			Main.popUp("Err Play media:<br>"+e.message);
			loadDataSrc(url);
		}
		if(subsrc.length>0) Playerinf(" ");
	}	
}